import { Suspense } from "react";
import { getDashboard, type Record } from "@/lib/data";
import Link from "next/link";
import { CalibrationChart, SeasonChart } from "./charts";
import { slateEmailConfig } from "@/lib/subscribe";
import { Hero } from "./hero";
import { Slate } from "./slate";
import { SubscribeForm } from "./subscribe-form";
import { TeamChips } from "./team-chips";
import { DATASET, REPO, ResultsTable, Section, TONES, Tile, longDate, pct } from "./ui";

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
    <div className="mt-3 rounded-2xl border border-line bg-surface p-5">
      <h3 className="font-display text-lg">How much of this is luck?</h3>
      <p className="mt-2 max-w-3xl font-serif text-base leading-7 text-ink-2">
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
      <div className="rounded-2xl border border-dashed border-line p-4 text-sm text-ink-2">
        The live record starts with the first slate below. Results are graded the morning after each game.
      </div>
    );
  }
  const hits = Math.round((r.accuracy ?? 0) * r.n);
  const [lo, hi] = shareRange(r.accuracy ?? 0, r.n);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile tone={TONES.white} label="Live record" value={`${hits}-${r.n - hits}`}
          note={`${pct(r.accuracy ?? 0, 1)} of ${r.n} winners picked. With this few games the true rate could be anywhere from ${pct(lo)} to ${pct(hi)}`} />
        <Tile tone={TONES.blue} label="Live log loss" value={(r.log_loss ?? 0).toFixed(4)} note="Lower is better. A coin flip scores 0.6931" />
        <Tile tone={TONES.orange} label="Betting market, same games" value={r.market_ll === null ? "n/a" : r.market_ll.toFixed(4)}
          note={r.n_market ? `Model ${r.model_ll_mkt!.toFixed(4)} on the ${r.n_market} games with a moneyline` : "No pre-game prices captured yet"} />
        <Tile tone={TONES.purple} label="Kalshi, same games" value={r.kalshi_ll === null ? "n/a" : r.kalshi_ll.toFixed(4)}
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
      <Hero games={d.slate} live={d.live} backtest={b} />
      <div className="mx-auto w-full max-w-6xl px-5">
      <header className="mt-10">
        <h1 className="max-w-4xl font-display text-3xl leading-[1.05] sm:text-5xl">
          NHL win probabilities, published before every game and scored in public.
        </h1>
        <p className="mt-4 max-w-2xl font-serif text-lg leading-7 text-ink-2">
          A model retrains each morning on every NHL game since 2013, predicts the day&apos;s slate, then gets graded against the
          final score, the bookmakers and the Kalshi prediction market.
        </p>
        <p className="label mt-4 text-ink-2">
          {d.run ? `Model retrained ${d.run.run_at} ET on ${d.run.n_train.toLocaleString()} games through ${d.run.trained_through}` : "Waiting for the first model run"}
        </p>
      </header>

      <Section id="slate"
        title={d.slate.length ? `${slateDone ? "Latest slate" : "Next slate"}: ${longDate(d.slate[0].game_date)}` : "Next slate"}
        sub="The brighter team is the model's pick, and the bar shows its win probability. The orange tick marks where the betting market puts the same game, and on game day a purple dot shows the Kalshi prediction market. Under each game are the three inputs that moved its number most, in percentage points for the pick, and any regulars the injury report lists as out. Predictions lock at puck drop.">
        {d.slate.length ? <Slate games={d.slate} /> : <p className="text-sm text-ink-2">No games on the schedule in the next two days.</p>}
        {/* Shown only once the email settings exist, so the form never leads to an error. */}
        {slateEmailConfig() && <div className="mt-6"><SubscribeForm /></div>}
      </Section>

      <Section title="Pick a team" sub="Every prediction the model has made for a team, with the final score and whether it was right. A dot marks the teams on this slate.">
        <TeamChips playing={d.slate.flatMap((g) => [g.away, g.home])} />
      </Section>

      <Section title="Live track record" sub="Only predictions published here before the game count. Nothing is edited after the fact.">
        <LiveTiles r={d.live} backtest={d.backtest} />
      </Section>

      <Section
        title="Backtest"
        sub={`Before going live the model was tested the honest way: for each season since 2017-18 it was trained only on earlier seasons, then asked to predict that season. That is ${b.n.toLocaleString()} games it had never seen.`}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile tone={TONES.green} label="Winners picked" value={pct(b.accuracy ?? 0, 1)} note="Picking the home team every time gets 53.7%" />
          <Tile tone={TONES.yellow} label="Log loss" value={(b.log_loss ?? 0).toFixed(4)} note="Coin flip 0.6931, home-ice baseline 0.6905" />
          <Tile tone={TONES.teal} label="Model vs market" value={`${b.model_ll_mkt?.toFixed(4)} vs ${b.market_ll?.toFixed(4)}`}
            note={`Log loss on the ${b.n_market.toLocaleString()} games with a pre-game price. The market is sharper.`} />
          <Tile tone={TONES.pink} label="Winners, same games" value={`${pct(b.model_acc_mkt ?? 0, 1)} vs ${pct(b.market_acc ?? 0, 1)}`} note="Model vs market favourite" />
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold">When the model says 60%, does the home team win 60% of the time?</h3>
            <p className="mb-2 mt-0.5 text-xs text-ink-2">Dots on the dashed line mean the probabilities can be taken at face value.</p>
            <CalibrationChart rows={d.calibration} />
          </div>
          <div className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold">Log loss by season (lower is better)</h3>
            <p className="mb-2 mt-0.5 text-xs text-ink-2">The model beats the naive baseline every season and trails the market by a small margin.</p>
            <SeasonChart rows={d.seasons} />
          </div>
        </div>
      </Section>

      <Section title="Most recent results">
        <ResultsTable games={d.recent} />
        <p className="mt-3 text-sm">
          <Link className="inline-block rounded-full bg-accent px-5 py-2.5 font-semibold text-black" href="/history">See every prediction</Link>
        </p>
      </Section>
      </div>
    </>
  );
}

export default function Home() {
  return (
    <main className="pb-20">
      <Suspense fallback={<p className="mx-auto mt-12 w-full max-w-6xl px-5 text-sm text-ink-2">Loading the latest predictions…</p>}>
        <Dashboard />
      </Suspense>

      <div className="mx-auto w-full max-w-6xl px-5">
      <Section title="How it works">
        <div className="grid gap-x-10 gap-y-5 font-serif text-base leading-7 text-ink-2 sm:grid-cols-2">
          <p>
            <span className="font-semibold text-ink">Data.</span> Game results and shot-quality stats come from the open{" "}
            <a className="underline" href={DATASET}>jjerlee/nhl-analytics</a> dataset on Hugging Face, which refreshes daily. The
            schedule and overnight scores come from the NHL&apos;s public API.
          </p>
          <p>
            <span className="font-semibold text-ink">Features.</span> A margin-adjusted Elo rating, each team&apos;s last 10 and 40
            games of goal difference, expected-goal share, high-danger chance share and goaltending above expected, rest days and
            back-to-backs, and the strength of the lineup each team is expected to dress, adjusted for the injury report. Every
            feature uses only games that started earlier.
          </p>
          <p>
            <span className="font-semibold text-ink">Model.</span> Regularised logistic regression. A gradient-boosted model was
            tested on the same walk-forward splits and scored worse (0.668 vs 0.664 log loss), so the simpler model ships.
          </p>
          <p>
            <span className="font-semibold text-ink">Honesty rules.</span> A prediction can update until the scheduled start, then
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
      </div>
    </main>
  );
}
