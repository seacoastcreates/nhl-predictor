// Emails the day's slate to subscribers, once per game day, as a Resend broadcast.
//
//   node scripts/send-slate.mjs                 what the scheduled job runs
//   node scripts/send-slate.mjs --dry-run       writes slate-email.html, sends nothing
//   node scripts/send-slate.mjs --test a@b.com  sends the email to one address only
//
// The scheduled job calls this every hour. It does nothing before 10 AM
// Eastern, after 3 PM, on a day with no games left to play, or when that day's
// email has already gone out. The slate_emails table records each day sent.
//
// Needs DATABASE_URL, and to send: RESEND_API_KEY, RESEND_SLATE_FROM, RESEND_SLATE_SEGMENT_ID.
import { writeFileSync } from "node:fs";
import postgres from "postgres";
import { Resend } from "resend";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const testTo = args.includes("--test") ? args[args.indexOf("--test") + 1] : null;
const SITE = "https://nhl.36dunes.com";
const [FIRST_HOUR, LAST_HOUR] = [10, 15]; // Eastern

const url = process.env.DATABASE_URL ?? "";
const sql = postgres(url, { ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require", max: 1, prepare: false });
const done = async (message) => {
  console.log(message);
  await sql.end();
  process.exit(0);
};

const [{ day, hour }] = await sql`
  SELECT to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS day,
         extract(hour FROM now() AT TIME ZONE 'America/New_York')::int AS hour`;
if (!dryRun && !testTo && (hour < FIRST_HOUR || hour > LAST_HOUR)) await done(`It is ${hour}:00 Eastern, outside the sending window. Nothing sent.`);

const games = await sql`
  SELECT home, away, p_home, market_p_home, kalshi_p_home, drivers,
         to_char(start_utc AT TIME ZONE 'America/New_York', 'FMHH12:MI AM') AS time_et
  FROM predictions
  WHERE source = 'live' AND game_date = ${day}::date AND start_utc > now()
  ORDER BY start_utc, game_id`;
if (!games.length) await done(`No games left to play on ${day}. Nothing sent.`);

await sql`CREATE TABLE IF NOT EXISTS slate_emails (day date PRIMARY KEY, sent_at timestamptz NOT NULL DEFAULT now(), broadcast_id text)`;

const loss = (p) => sql`-(CASE WHEN home_win THEN ln(${p}) ELSE ln(1 - ${p}) END)`;
const [[last], [live]] = await Promise.all([
  sql`SELECT to_char(game_date, 'FMMonth FMDD') AS label, count(*)::int AS n,
             count(*) FILTER (WHERE (p_home > 0.5) = home_win)::int AS hits
      FROM predictions WHERE source = 'live' AND home_win IS NOT NULL
        AND game_date = (SELECT max(game_date) FROM predictions WHERE source = 'live' AND home_win IS NOT NULL)
      GROUP BY game_date`,
  sql`SELECT count(*)::int AS n, count(*) FILTER (WHERE (p_home > 0.5) = home_win)::int AS hits,
             count(market_p_home)::int AS n_market,
             (avg(${loss(sql`p_home`)}) FILTER (WHERE market_p_home IS NOT NULL))::float AS model_ll,
             (avg(${loss(sql`market_p_home`)}) FILTER (WHERE market_p_home IS NOT NULL))::float AS market_ll
      FROM predictions WHERE source = 'live' AND home_win IS NOT NULL`,
]);

const pct = (v) => `${Math.round(v * 100)}%`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const side = (g, p) => `${p > 0.5 ? g.home : g.away} ${pct(Math.max(p, 1 - p))}`;
// The benchmark for a game: Kalshi when it has traded enough to be priced, otherwise the moneyline.
const bench = (g) => g.kalshi_p_home ?? g.market_p_home;
const benchName = (g) => (g.kalshi_p_home !== null ? "Kalshi" : "the betting market");

const priced = games.filter((g) => bench(g) !== null);
const apart = priced.length ? priced.reduce((a, b) => (Math.abs(b.p_home - bench(b)) > Math.abs(a.p_home - bench(a)) ? b : a)) : null;
const surest = games.reduce((a, b) => (Math.abs(b.p_home - 0.5) > Math.abs(a.p_home - 0.5) ? b : a));
const gap = apart ? Math.round(Math.abs(apart.p_home - bench(apart)) * 100) : 0;

const lead = apart && gap >= 2
  ? `The model and ${benchName(apart)} are furthest apart on ${apart.away} at ${apart.home}: the model has ${side(apart, apart.p_home)}, ${benchName(apart)} has ${side(apart, bench(apart))}. That is a gap of ${gap} points. When the two disagree, the market has usually been the one that was right.`
  : `The model's firmest pick tonight is ${side(surest, surest.p_home)}, in ${surest.away} at ${surest.home}.${apart ? " It and the market agree to within a point or two on every game." : " Market prices were not posted yet when this was sent."}`;

const out = (g) => {
  const o = g.drivers?.out;
  if (!o) return "";
  return [[g.away, o.away], [g.home, o.home]].filter(([, n]) => n.length).map(([t, n]) => `${t} without ${n.join(", ")}`).join("; ");
};
const record = live.n
  ? `Live record: ${live.hits}-${live.n - live.hits} (${pct(live.hits / live.n)}) over ${live.n} games.` +
    (live.n_market ? ` Log loss on the ${live.n_market} games with a moneyline: model ${live.model_ll.toFixed(4)}, market ${live.market_ll.toFixed(4)} (lower is better).` : "")
  : "";
const yesterday = last ? `Last slate (${last.label}): ${last.hits} of ${last.n} winners picked.` : "";

const dateLabel = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
const subject = `NHL, ${dateLabel}: ${games.length} ${games.length === 1 ? "game" : "games"}, ${apart && gap >= 2 ? `biggest gap on ${apart.away} at ${apart.home}` : `firmest pick ${side(surest, surest.p_home)}`}`;

const cell = "padding:10px 8px;border-bottom:1px solid #e4e2dc;font-size:14px;line-height:1.4;vertical-align:top";
const rows = games.map((g) => `<tr>
  <td style="${cell};color:#666;white-space:nowrap">${esc(g.time_et)}</td>
  <td style="${cell}"><strong>${esc(g.away)} at ${esc(g.home)}</strong>${out(g) ? `<br><span style="color:#666;font-size:12px">${esc(out(g))}</span>` : ""}</td>
  <td style="${cell};white-space:nowrap"><strong style="color:#257de0">${esc(side(g, g.p_home))}</strong></td>
  <td style="${cell};color:#666;white-space:nowrap">${bench(g) === null ? "n/a" : esc(side(g, bench(g)))}</td>
</tr>`).join("");

const html = `<!doctype html><html><body style="margin:0;background:#f6f5f1;padding:32px 16px;font-family:-apple-system,'Segoe UI',Arial,sans-serif;color:#191919">
<div style="max-width:560px;margin:0 auto">
  <p style="font-size:13px;font-weight:700;letter-spacing:.1em;margin:0 0 20px"><a href="${SITE}" style="color:#191919;text-decoration:none">OPEN <span style="color:#257de0">NET</span></a></p>
  <h1 style="font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-.02em;margin:0 0 12px">${esc(dateLabel)}: ${games.length} ${games.length === 1 ? "game" : "games"}</h1>
  <p style="font-size:16px;line-height:1.55;margin:0 0 20px">${esc(lead)}</p>
  <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e4e2dc;border-radius:10px">
    <tr>${["ET", "Game", "Model", "Market"].map((h) => `<th align="left" style="padding:10px 8px;border-bottom:1px solid #e4e2dc;font-size:12px;font-weight:600;color:#666">${h}</th>`).join("")}</tr>
    ${rows}
  </table>
  <p style="font-size:12px;line-height:1.5;color:#666;margin:10px 0 24px">Market is Kalshi's price where a game has traded enough to have one, otherwise the bookmakers' moneyline. Predictions can still move until puck drop.</p>
  <p style="font-size:14px;line-height:1.55;color:#444;margin:0 0 24px">${esc([yesterday, record].filter(Boolean).join(" "))}</p>
  <p style="margin:0 0 32px"><a href="${SITE}" style="display:inline-block;background:#257de0;color:#fff;font-size:15px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px">See the full slate</a></p>
  <p style="font-size:12px;line-height:1.5;color:#666;border-top:1px solid #e4e2dc;padding-top:16px;margin:0">A forecasting project by <a href="https://36dunes.com" style="color:#666">36 Dunes</a>, not betting advice. You are getting this because you signed up at nhl.36dunes.com. <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#666">Unsubscribe</a></p>
</div></body></html>`;
const text = [
  `Open Net: ${dateLabel}`, "", lead, "",
  ...games.map((g) => `${g.time_et} ET  ${g.away} at ${g.home}: model ${side(g, g.p_home)}, market ${bench(g) === null ? "n/a" : side(g, bench(g))}${out(g) ? ` (${out(g)})` : ""}`),
  "", [yesterday, record].filter(Boolean).join(" "), "", `Full slate: ${SITE}`, "",
  "A forecasting project by 36 Dunes, not betting advice. You are getting this because you signed up at nhl.36dunes.com.",
  "Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}",
].join("\n");

if (dryRun) {
  writeFileSync("slate-email.html", html);
  await done(`Subject: ${subject}\nWrote slate-email.html. Nothing sent.`);
}

const { RESEND_API_KEY, RESEND_SLATE_FROM, RESEND_SLATE_SEGMENT_ID } = process.env;
if (!RESEND_API_KEY || !RESEND_SLATE_FROM || (!testTo && !RESEND_SLATE_SEGMENT_ID)) {
  await done("RESEND_API_KEY, RESEND_SLATE_FROM or RESEND_SLATE_SEGMENT_ID is not set. Nothing sent.");
}
const resend = new Resend(RESEND_API_KEY);

if (testTo) {
  const plain = (s) => s.replaceAll("{{{RESEND_UNSUBSCRIBE_URL}}}", SITE);
  const sent = await resend.emails.send({ from: RESEND_SLATE_FROM, to: [testTo], subject: `[test] ${subject}`, html: plain(html), text: plain(text) });
  await done(sent.error ? `Test send failed: ${sent.error.message}` : `Test email sent to ${testTo}.`);
}

// Claim the day before sending, so two overlapping runs cannot both send.
const claimed = await sql`INSERT INTO slate_emails (day) VALUES (${day}::date) ON CONFLICT DO NOTHING RETURNING day`;
if (!claimed.length) await done(`The ${day} slate email has already gone out. Nothing sent.`);

const created = await resend.broadcasts.create({
  name: `Open Net slate: ${day}`, from: RESEND_SLATE_FROM, subject, previewText: lead.slice(0, 140),
  html, text, segmentId: RESEND_SLATE_SEGMENT_ID, send: true,
});
if (created.error) {
  // Release the claim so the next hourly run tries again.
  await sql`DELETE FROM slate_emails WHERE day = ${day}::date`;
  console.error("Could not send the slate email:", created.error.message);
  await sql.end();
  process.exit(1);
}
await sql`UPDATE slate_emails SET broadcast_id = ${created.data.id} WHERE day = ${day}::date`;
await done(`Sent the ${day} slate to subscribers. Broadcast id: ${created.data.id}`);
