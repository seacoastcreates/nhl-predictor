import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { HISTORY_PAGE_SIZE, PAPER_BIG_GAP, PAPER_STAKE, getHistory, getPaperBets, type HistoryFilter } from "@/lib/data";
import { ResultsTable, Section, Tile, pct, seasonLabel, shortDate } from "../ui";

export const metadata: Metadata = {
  title: "Prediction history | Open Net",
  description: "Every Open Net prediction with the final score, the market price and whether the model got it right.",
};

type Params = { [key: string]: string | string[] | undefined };

function parse(p: Params): HistoryFilter {
  const one = (k: string) => (Array.isArray(p[k]) ? p[k][0] : p[k]) ?? "";
  const source = one("source");
  const season = one("season");
  const team = one("team").toUpperCase();
  const page = Number.parseInt(one("page"), 10);
  return {
    source: source === "live" || source === "backtest" ? source : null,
    season: /^\d{8}$/.test(season) ? Number(season) : null,
    team: /^[A-Z]{2,4}$/.test(team) ? team : null,
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10000) : 1,
  };
}

function href(f: HistoryFilter, page: number) {
  const q = new URLSearchParams();
  if (f.source) q.set("source", f.source);
  if (f.season) q.set("season", String(f.season));
  if (f.team) q.set("team", f.team);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/history?${s}` : "/history";
}

const field = "h-9 rounded-md border border-line bg-surface px-2.5 text-sm text-ink";

async function History({ searchParams }: { searchParams: Promise<Params> }) {
  const f = parse(await searchParams);
  const d = await getHistory(f);
  const r = d.record;
  const pages = Math.max(1, Math.ceil(d.total / HISTORY_PAGE_SIZE));
  const hits = Math.round((r.accuracy ?? 0) * r.n);
  const filtered = Boolean(f.source || f.season || f.team);
  const first = (f.page - 1) * HISTORY_PAGE_SIZE + 1;
  const pager = "rounded-md border border-line bg-surface px-3 py-1.5 font-medium hover:bg-track";

  return (
    <>
      <Form action="/history" className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs text-ink-2">
          Source
          <select name="source" defaultValue={f.source ?? ""} className={field}>
            <option value="">Live and backtest</option>
            <option value="live">Live only</option>
            <option value="backtest">Backtest only</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          Season
          <select name="season" defaultValue={f.season ?? ""} className={field}>
            <option value="">All seasons</option>
            {d.seasons.map((s) => <option key={s} value={s}>{seasonLabel(s)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-ink-2">
          Team
          <select name="team" defaultValue={f.team ?? ""} className={field}>
            <option value="">All teams</option>
            {d.teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-md bg-model px-4 text-sm font-medium text-white hover:opacity-90">Apply</button>
        {filtered && <Link href="/history" className="h-9 content-center text-sm text-ink-2 underline">Clear</Link>}
      </Form>

      {r.n > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Record" value={`${hits.toLocaleString()}-${(r.n - hits).toLocaleString()}`} note={`${r.n.toLocaleString()} graded games`} />
          <Tile label="Winners picked" value={pct(r.accuracy ?? 0, 1)} note="Share of games where the model's favourite won" />
          <Tile label="Log loss" value={(r.log_loss ?? 0).toFixed(4)} note="Lower is better. A coin flip scores 0.6931" />
          <Tile label="Market, same games" value={r.market_ll === null ? "n/a" : r.market_ll.toFixed(4)}
            note={r.n_market ? `Model ${r.model_ll_mkt!.toFixed(4)} on the ${r.n_market.toLocaleString()} games with a price` : "No pre-game prices for these games"} />
        </div>
      )}

      <div className="mt-6">
        {d.rows.length ? (
          <ResultsTable games={d.rows} year />
        ) : (
          <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-2">
            {d.total ? "There is no page this far back." : "No predictions match these filters yet."}{" "}
            <Link href={d.total ? href(f, 1) : "/history"} className="underline">{d.total ? "Back to the first page" : "Clear the filters"}</Link>
          </p>
        )}
      </div>

      {d.rows.length > 0 && (
        <div className="tnum mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-2">
          <span>
            {first.toLocaleString()} to {(first + d.rows.length - 1).toLocaleString()} of {d.total.toLocaleString()} predictions
          </span>
          <span className="flex items-center gap-2">
            {f.page > 1 && <Link href={href(f, f.page - 1)} className={pager}>← Newer</Link>}
            <span>Page {f.page} of {pages.toLocaleString()}</span>
            {f.page < pages && <Link href={href(f, f.page + 1)} className={pager}>Older →</Link>}
          </span>
        </div>
      )}
    </>
  );
}

const money = (v: number) => `${v < 0 ? "\u2212" : "+"}$${Math.abs(Math.round(v)).toLocaleString()}`;

async function PaperBets() {
  const { rows, summary: s } = await getPaperBets();
  const big = `${Math.round(PAPER_BIG_GAP * 100)} points`;

  return (
    <Section
      title="Paper bets against Kalshi"
      sub={`Would acting on the model have made money? For every game with a Kalshi price, this places a pretend $${PAPER_STAKE} on whichever team the model rates higher than Kalshi does, at Kalshi's last price before puck drop plus its trading fee. No real money is involved.`}>
      {s.n > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Paper record" value={`${s.wins}-${s.n - s.wins}`} note={`${s.n.toLocaleString()} graded bets${s.open ? `, ${s.open} awaiting a result` : ""}`} />
          <Tile label={`Net at $${PAPER_STAKE} a game`} value={money(s.pnl)} note={`$${(s.n * PAPER_STAKE).toLocaleString()} staked in total`} />
          <Tile label="Return on stake" value={`${s.pnl < 0 ? "\u2212" : "+"}${pct(Math.abs(s.pnl) / (s.n * PAPER_STAKE), 1)}`}
            note="After fees. Fewer than a few hundred bets is mostly luck" />
          <Tile label={`Gaps of ${big} or more`} value={s.n_big ? `${s.wins_big}-${s.n_big - s.wins_big}` : "n/a"}
            note={s.n_big ? `${money(s.pnl_big)} on the games where model and Kalshi disagreed most` : "No graded bets with a gap this large yet"} />
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-2">
          {s.open
            ? `${s.open} paper ${s.open === 1 ? "bet is" : "bets are"} placed and awaiting a result. Bets are graded the morning after each game.`
            : "No paper bets yet. The first ones are placed when the next slate with Kalshi prices starts."}
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="tnum w-full min-w-[600px] text-sm">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                {["Date", "Game", "Bet", "Model", "Kalshi price", "Result", "Profit"].map((h) => (
                  <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.game_id} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{shortDate(b.game_date, true)}</td>
                  <td className="px-4 py-2.5">{b.away} @ {b.home}</td>
                  <td className="px-4 py-2.5 font-medium">{b.side}</td>
                  <td className="px-4 py-2.5">{pct(b.model_p)}</td>
                  <td className="px-4 py-2.5 text-ink-2">{Math.round(b.price * 100)}¢</td>
                  <td className="px-4 py-2.5">
                    {b.won === null ? <span className="text-xs text-ink-2">Awaiting result</span> : b.won ? "Won" : "Lost"}
                  </td>
                  <td className={`px-4 py-2.5 ${b.pnl === null ? "text-ink-2" : "font-medium"}`}>{b.pnl === null ? "n/a" : money(b.pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && <p className="mt-2 text-xs text-ink-2">The 25 most recent paper bets. This is a record of the model, not betting advice.</p>}
    </Section>
  );
}

export default function HistoryPage({ searchParams }: PageProps<"/history">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-20 pt-10">
      <h1 className="font-display text-3xl leading-tight sm:text-5xl">Prediction history</h1>
      <p className="mt-3 max-w-2xl text-ink-2">
        Every prediction the model has made, newest first, with the final score and what the betting market said. A game appears
        here once it starts, which is the moment its prediction locks.
      </p>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">
        <span className="font-medium text-ink">Live</span> rows were published on this site before the game.{" "}
        <span className="font-medium text-ink">Backtest</span> rows come from the walk-forward test, where each season was
        predicted by a model trained only on earlier seasons. <Link href="/model" className="underline">How the model works</Link>.
      </p>

      <Suspense fallback={null}>
        <PaperBets />
      </Suspense>

      <h2 className="mt-12 text-lg font-semibold tracking-tight">All predictions</h2>
      <Suspense fallback={<p className="mt-8 text-sm text-ink-2">Loading predictions…</p>}>
        <History searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
