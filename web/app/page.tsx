import { Suspense } from "react";
import { getDashboard, type Drivers, type Game, type Record } from "@/lib/data";
import Link from "next/link";
import { CalibrationChart, SeasonChart } from "./charts";
import { slateEmailConfig } from "@/lib/subscribe";
import { SubscribeForm } from "./subscribe-form";
import { DATASET, REPO, ResultsTable, Section, Tile, Verdict, longDate, pct } from "./ui";

const REASON: { [k in Exclude<keyof Drivers, "out">]: string } = {
  rating: "season rating", form10: "last 10 games", form40: "last 40 games", goalie: "goaltending",
  rest: "rest", lineup: "lineup", home: "home ice",
};

/** The three inputs that moved a game's number most, in percentage points for the model's pick. */
function Why({ g }: { g: Game }) {
  if (!g.drivers) return null;
  const sign = g.p_home > 0.5 ? 1 : -1;
  // Near an even game one unit of log-odds is worth about 25 points of probability.
  const parts = (Object.keys(REASON) as (keyof typeof REASON)[])
    .map((k) => ({ label: REASON[k], pts: Math.round(sign * (g.drivers![k] ?? 0) * 25) }))
    .filter((x) => x.pts !== 0)
    .sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts))
    .slice(0, 3);
  const out = g.drivers.out;
  const missing = out ? ([[g.away, out.away], [g.home, out.home]] as const).filter(([, names]) => names.length > 0) : [];
  if (!parts.length && !missing.length) return null;
  return (
    <div className="mt-3 border-t border-line pt-2.5 text-xs leading-5 text-ink-2">
      {parts.length > 0 && (
        <p>
          <span className="font-medium text-ink">Why {g.p_home > 0.5 ? g.home : g.away}:</span>{" "}
          {parts.map((x, i) => (
            <span key={x.label} className="tnum">
              {i > 0 && ", "}{x.label} {x.pts > 0 ? "+" : "\u2212"}{Math.abs(x.pts)}
            </span>
          ))}
        </p>
      )}
      {missing.map(([team, names]) => (
        <p key={team}><span className="font-medium text-ink">{team} without:</span> {names.join(", ")}</p>
      ))}
    </div>
  );
}

function GameCard({ g }: { g: Game }) {
  const pAway = 1 - g.p_home;
  const homePick = g.p_home > 0.5;
  const final = g.home_win !== null;
  const mktAway = g.market_p_home === null ? null : 1 - g.market_p_home;
  const mktFav = g.market_p_home === null ? null : g.market_p_home > 0.5 ? g.home : g.away;
  const mktP = g.market_p_home === null ? null : Math.max(g.market_p_home, 1 - g.market_p_home);
  const kal = g.kalshi_p_home;
  const kalFav = kal === null ? null : kal > 0.5 ? g.home : g.away;

  const Team = ({ abbr, p, pick, score, align }: { abbr: string; p: number; pick: boolean; score: number | null; align: "left" | "right" }) => (
    <div className={align === "right" ? "text-right" : ""}>
      <div className="text-[11px] uppercase tracking-wide text-ink-2">{align === "left" ? "Away" : "Home"}</div>
      <div className={`flex items-baseline gap-2 ${align === "right" ? "flex-row-reverse" : ""}`}>
        <span className="text-xl font-semibold tracking-tight">{abbr}</span>
        {score !== null && <span className="tnum text-xl text-ink-2">{score}</span>}
      </div>
      <div className={`tnum text-sm ${pick ? "font-semibold" : "text-ink-2"}`}>{pct(p)}</div>
    </div>
  );

  return (
    <article className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between text-xs text-ink-2">
        <span>{final ? `Final${g.overtime ? " (OT/SO)" : ""}` : g.started ? "In progress" : `${g.time_et} ET`}</span>
        <Verdict g={g} />
      </div>
      <div className="flex items-end justify-between">
        <Team abbr={g.away} p={pAway} pick={!homePick} score={g.away_score} align="left" />
        <Team abbr={g.home} p={g.p_home} pick={homePick} score={g.home_score} align="right" />
      </div>
      <div className="relative mt-3 pt-2">
        <div className="flex h-2.5 gap-0.5" title={`Model: ${g.away} ${pct(pAway)}, ${g.home} ${pct(g.p_home)}`}>
          <div className={`rounded-l-full ${homePick ? "bg-track" : "bg-model"}`} style={{ width: pct(pAway, 1) }} />
          <div className={`flex-1 rounded-r-full ${homePick ? "bg-model" : "bg-track"}`} />
        </div>
        {mktAway !== null && (
          <div className="absolute top-0 h-[18px] w-0.5 -translate-x-1/2 rounded bg-market" style={{ left: pct(mktAway, 1) }} aria-hidden />
        )}
        {kal !== null && (
          <div className="absolute top-[9px] size-2 -translate-x-1/2 rounded-full bg-kalshi ring-2 ring-surface" style={{ left: pct(1 - kal, 1) }} aria-hidden />
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        {mktFav ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-3 w-0.5 rounded bg-market" />Market: {mktFav} {pct(mktP!)}
          </span>
        ) : (
          <span>Market price not posted yet</span>
        )}
        {kal !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block size-2 rounded-full bg-kalshi" />Kalshi: {kalFav} {pct(Math.max(kal, 1 - kal))}
          </span>
        )}
      </div>
      <Why g={g} />
    </article>
  );
}

// 95% range for a share of n games (Wilson interval).
function shareRange(share: number, n: number): [number, number] {
  const z = 1.96;
  const mid = (share + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((share * (1 - share)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [mid - half, mid + half];
}

/** Says in plain words whether the live gap to a benchmark means anything yet. */
function Luck({ live, backtest }: { live: Record; backtest: Record }) {
  const bench = live.gap_mkt !== null && live.gap_mkt_se
    ? { name: "the betting market", n: live.n_market, gap: live.gap_mkt, se: live.gap_mkt_se }
    : live.gap_kal !== null && live.gap_kal_se
      ? { name: "Kalshi", n: live.n_kalshi, gap: live.gap_kal, se: live.gap_kal_se }
      : null;
  if (!bench) return null;
  const half = 1.96 * bench.se;
  const clear = Math.abs(bench.gap) > half;
  // Games needed before a gap the size of the backtest's would stand clear of chance.
  const bg = backtest.gap_mkt, bse = backtest.gap_mkt_se;
  const needed = bg && bse && bg > 0 ? Math.round((1.96 * bse * Math.sqrt(backtest.n_market)) / bg) ** 2 : null;
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface p-4 text-sm leading-6 text-ink-2">
      <h3 className="font-semibold text-ink">How much of this is luck?</h3>
      <p className="mt-1">
        On the {bench.n.toLocaleString()} live games {bench.name} priced, the model&apos;s log loss is{" "}
        {Math.abs(bench.gap).toFixed(4)} a game {bench.gap < 0 ? "better" : "worse"} than its benchmark, give or take{" "}
        {half.toFixed(4)}.{" "}
        {clear
          ? `That range does not reach zero, so the gap is unlikely to be chance.`
          : `That range includes zero, so these games cannot yet say which of the two is better.`}
        {needed && (
          <> In the backtest the model trailed the market by {bg!.toFixed(4)} a game. A gap that small takes about{" "}
            {(Math.round(needed / 100) * 100).toLocaleString()} priced games to show up clearly, or about{" "}
            {(needed / 1312).toFixed(1)} regular seasons.</>
        )}
      </p>
    </div>
  );
}

function LiveTiles({ r, backtest }: { r: Record; backtest: Record }) {
  if (r.n === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-2">
        The live record starts with the first slate below. Results are graded the morning after each game.
      </div>
    );
  }
  const hits = Math.round((r.accuracy ?? 0) * r.n);
  const [lo, hi] = shareRange(r.accuracy ?? 0, r.n);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Live record" value={`${hits}-${r.n - hits}`}
          note={`${pct(r.accuracy ?? 0, 1)} of ${r.n} winners picked. With this few games the true rate could be anywhere from ${pct(lo)} to ${pct(hi)}`} />
        <Tile label="Live log loss" value={(r.log_loss ?? 0).toFixed(4)} note="Lower is better. A coin flip scores 0.6931" />
        <Tile label="Betting market, same games" value={r.market_ll === null ? "n/a" : r.market_ll.toFixed(4)}
          note={r.n_market ? `Model ${r.model_ll_mkt!.toFixed(4)} on the ${r.n_market} games with a moneyline` : "No pre-game prices captured yet"} />
        <Tile label="Kalshi, same games" value={r.kalshi_ll === null ? "n/a" : r.kalshi_ll.toFixed(4)}
          note={r.n_kalshi ? `Model ${r.model_ll_kal!.toFixed(4)} on the ${r.n_kalshi} games Kalshi priced` : "No graded games with a Kalshi price yet"} />
      </div>
      <Luck live={r} backtest={backtest} />
    </>
  );
}

async function Dashboard() {
  const d = await getDashboard();
  const b = d.backtest;
  const slateDone = d.slate.length > 0 && d.slate.every((g) => g.home_win !== null);

  return (
    <>
      <p className="mt-3 text-xs text-ink-2">
        {d.run ? `Model retrained ${d.run.run_at} ET on ${d.run.n_train.toLocaleString()} games through ${d.run.trained_through}.` : "Waiting for the first model run."}
      </p>

      <Section
        title={d.slate.length ? `${slateDone ? "Latest slate" : "Next slate"}: ${longDate(d.slate[0].game_date)}` : "Next slate"}
        sub="The blue side is the model's pick and the bar shows its win probability. The orange tick marks where the betting market puts the same game, and on game day a purple dot shows the Kalshi prediction market. Under each game are the three inputs that moved its number most, in percentage points for the pick, and any regulars the injury report lists as out. Predictions lock at puck drop.">
        {d.slate.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {d.slate.map((g) => <GameCard key={g.game_id} g={g} />)}
          </div>
        ) : (
          <p className="text-sm text-ink-2">No games on the schedule in the next two days.</p>
        )}
        {/* Shown only once the email settings exist, so the form never leads to an error. */}
        {slateEmailConfig() && <div className="mt-3"><SubscribeForm /></div>}
      </Section>

      <Section title="Live track record" sub="Only predictions published here before the game count. Nothing is edited after the fact.">
        <LiveTiles r={d.live} backtest={d.backtest} />
      </Section>

      <Section
        title="Backtest"
        sub={`Before going live the model was tested the honest way: for each season since 2017-18 it was trained only on earlier seasons, then asked to predict that season. That is ${b.n.toLocaleString()} games it had never seen.`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Winners picked" value={pct(b.accuracy ?? 0, 1)} note="Picking the home team every time gets 53.7%" />
          <Tile label="Log loss" value={(b.log_loss ?? 0).toFixed(4)} note="Coin flip 0.6931, home-ice baseline 0.6905" />
          <Tile label="Model vs market" value={`${b.model_ll_mkt?.toFixed(4)} vs ${b.market_ll?.toFixed(4)}`}
            note={`Log loss on the ${b.n_market.toLocaleString()} games with a pre-game price. The market is sharper.`} />
          <Tile label="Winners, same games" value={`${pct(b.model_acc_mkt ?? 0, 1)} vs ${pct(b.market_acc ?? 0, 1)}`} note="Model vs market favourite" />
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold">When the model says 60%, does the home team win 60% of the time?</h3>
            <p className="mb-2 mt-0.5 text-xs text-ink-2">Dots on the dashed line mean the probabilities can be taken at face value.</p>
            <CalibrationChart rows={d.calibration} />
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold">Log loss by season (lower is better)</h3>
            <p className="mb-2 mt-0.5 text-xs text-ink-2">The model beats the naive baseline every season and trails the market by a small margin.</p>
            <SeasonChart rows={d.seasons} />
          </div>
        </div>
      </Section>

      <Section title="Most recent results">
        <ResultsTable games={d.recent} />
        <p className="mt-3 text-sm">
          <Link className="font-medium text-model hover:underline" href="/history">See every prediction →</Link>
        </p>
      </Section>
    </>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-20 pt-10">
      <header>
        <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
          NHL win probabilities, published before every game and scored in public.
        </h1>
        <p className="mt-3 max-w-2xl text-ink-2">
          A model retrains each morning on every NHL game since 2013, predicts the day&apos;s slate, then gets graded against the
          final score, the bookmakers and the Kalshi prediction market.
        </p>
      </header>

      <Suspense fallback={<p className="mt-12 text-sm text-ink-2">Loading the latest predictions…</p>}>
        <Dashboard />
      </Suspense>

      <Section title="How it works">
        <div className="grid gap-x-10 gap-y-5 text-sm leading-6 text-ink-2 sm:grid-cols-2">
          <p>
            <span className="font-medium text-ink">Data.</span> Game results and shot-quality stats come from the open{" "}
            <a className="underline" href={DATASET}>jjerlee/nhl-analytics</a> dataset on Hugging Face, which refreshes daily. The
            schedule and overnight scores come from the NHL&apos;s public API.
          </p>
          <p>
            <span className="font-medium text-ink">Features.</span> A margin-adjusted Elo rating, each team&apos;s last 10 and 40
            games of goal difference, expected-goal share, high-danger chance share and goaltending above expected, rest days and
            back-to-backs, and the strength of the lineup each team is expected to dress, adjusted for the injury report. Every
            feature uses only games that started earlier.
          </p>
          <p>
            <span className="font-medium text-ink">Model.</span> Regularised logistic regression. A gradient-boosted model was
            tested on the same walk-forward splits and scored worse (0.668 vs 0.664 log loss), so the simpler model ships.
          </p>
          <p>
            <span className="font-medium text-ink">Honesty rules.</span> A prediction can update until the scheduled start, then
            the database refuses changes. Market prices only count if they were quoted before puck drop. Backtest rows are labelled
            and kept out of the live record.
          </p>
        </div>
        <p className="mt-6 text-sm text-ink-2">
          Hockey is the closest major sport to a coin flip, so a good model lands near 59% and nobody reliably beats the market.
          This is a forecasting project, not betting advice.{" "}
          <Link className="underline" href="/model">Read the full model explanation</Link> or see the{" "}
          <a className="underline" href={REPO}>source on GitHub</a>.
        </p>
      </Section>
    </main>
  );
}
