import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getModelRun } from "@/lib/data";
import { DATASET, REPO, pct } from "../ui";

export const metadata: Metadata = {
  title: "How the model works | Open Net",
  description: "What goes into Open Net's NHL win probabilities: the data, the 19 inputs, the logistic regression and how it was tested.",
};

const HF_MODEL = "https://huggingface.co/36Dunes/nhl-win-probability";

const STAT: { [k: string]: string } = {
  gd: "Goal difference",
  xgd: "Expected-goal difference",
  xg_share: "Expected-goal share",
  hd_share: "High-danger chance share",
  gsax: "Goaltending above expected",
  win: "Win rate",
};
const SINGLE: { [k: string]: string } = {
  elo_diff: "Elo rating",
  rest_diff: "Days of rest",
  home_b2b: "Home team on a back-to-back",
  away_b2b: "Away team on a back-to-back",
  playoff: "Playoff game",
  season_progress: "How far into the season",
  roster_diff: "Lineup strength",
};
function featureLabel(key: string) {
  if (SINGLE[key]) return SINGLE[key];
  const m = key.match(/^(.+)_(10|40)_diff$/);
  return m && STAT[m[1]] ? `${STAT[m[1]]}, last ${m[2]}` : key;
}

async function Weights() {
  const run = await getModelRun();
  if (!run) return <p className="text-sm text-ink-2">The weights appear here after the first training run.</p>;

  const { intercept = 0, ...rest } = run.coefficients;
  const rows = Object.entries(rest).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const max = Math.max(...rows.map(([, v]) => Math.abs(v)), 0.01);
  const homeIce = 1 / (1 + Math.exp(-intercept));

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
        <span>Weights from the run on {run.run_at} ET, trained on {run.n_train.toLocaleString()} games through {run.trained_through}</span>
        <span className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block size-2.5 rounded-sm bg-muted-mark" />Favours away</span>
          <span className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block size-2.5 rounded-sm bg-model" />Favours home</span>
        </span>
      </div>
      <ul className="tnum mt-3 grid gap-1.5 text-sm">
        {rows.map(([k, v]) => {
          const w = `${(Math.abs(v) / max) * 50}%`;
          return (
            <li key={k} className="grid grid-cols-[minmax(0,9.5rem)_1fr_3.5rem] items-center gap-3 sm:grid-cols-[17rem_1fr_3.5rem]">
              <span className="leading-5 text-ink-2">{featureLabel(k)}</span>
              <span className="relative h-3.5 rounded-sm bg-track">
                <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-line" />
                <span
                  aria-hidden
                  className={`absolute inset-y-0 ${v >= 0 ? "rounded-r-sm bg-model" : "rounded-l-sm bg-muted-mark"}`}
                  style={v >= 0 ? { left: "50%", width: w } : { right: "50%", width: w }}
                />
              </span>
              <span className="text-right">{v > 0 ? "+" : ""}{v.toFixed(3)}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-2">
        Each weight is the change in log-odds for a one standard deviation edge to the home team on that input. The starting
        point, before any input, is {intercept.toFixed(3)}, which gives the home team {pct(homeIce, 1)} against an evenly matched
        opponent.
      </p>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 grid gap-3 text-[15px] leading-7 text-ink-2 [&_a]:underline [&_strong]:font-medium [&_strong]:text-ink">{children}</div>
    </section>
  );
}

const INPUTS: [string, string, string][] = [
  ["Elo rating", "1", "A running strength rating for each team, updated after every game. Explained below."],
  ["Goal difference", "2", "Goals for minus goals against per game."],
  ["Expected-goal difference", "2", "The same, using expected goals: each shot is worth its chance of going in, given where and how it was taken."],
  ["Expected-goal share", "2", "The team's share of all expected goals in its games. A measure of who controls play."],
  ["High-danger chance share", "2", "The team's share of the chances from the most dangerous areas of the ice."],
  ["Goaltending above expected", "2", "Goals the goaltending saved compared with what the shots faced should have produced."],
  ["Win rate", "2", "Share of recent games won."],
  ["Lineup strength", "1", "How productive the skaters each team is expected to dress have been: every skater's points per game over his last 82 games, added up across the lineup."],
  ["Days of rest", "1", "Days since each team last played, capped at seven."],
  ["Back-to-back", "2", "One flag per team for playing on consecutive days."],
  ["Playoff game", "1", "Whether the game is in the playoffs."],
  ["Season progress", "1", "How far into the season the two teams are, from 0 to 1."],
];

const REJECTED: [string, string, string][] = [
  ["Starting goalie, known in advance", "\u22120.0005", "A rating of each goalie's saves above expected, applied to the goalie who really started. A small gain, but the starter is not published before the game."],
  ["Starting goalie, guessed", "+0.0002", "The same rating, weighted by who started the team's last ten games. No gain."],
  ["Special teams", "\u22120.0002", "Power-play goals for and against and penalty minutes over 40 games. Goal difference already covers it."],
  ["Shot share", "0.0000", "Share of shots on goal and of unblocked shot attempts. Expected goals already cover it."],
  ["Travel and time zones", "+0.0001", "Distance flown since the last game, time zones crossed, length of the road trip."],
  ["Tuned Elo settings", "\u22120.0001", "Sixty combinations of update speed, home-ice value and season carry-over. The best differed between early and late seasons, a sign of noise."],
];

const TESTED: [string, string, string, boolean][] = [
  ["Always the historical home-win rate", "0.6905", "53.7%", false],
  ["Elo rating only", "0.6702", "58.5%", false],
  ["Gradient boosting (LightGBM)", "0.6676", "58.9%", false],
  ["Logistic regression without lineup strength (the first version)", "0.6658", "58.9%", false],
  ["Logistic regression (the one that ships)", "0.6644", "59.2%", true],
];

export default function ModelPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-20 pt-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">How the model works</h1>
      <p className="mt-3 text-ink-2">
        Open Net gives every NHL game one number: the chance the home team wins, with overtime and shootouts counted. This page
        explains where that number comes from, how it was tested and what it cannot see.
      </p>

      <Block title="The short version">
        <p>
          For each game the model looks at 19 numbers that compare the home team with the away team: how strong each has been
          over the long run, how well each has played lately, how rested each is, and how good the players in tonight&apos;s
          expected lineup are. A logistic regression turns those 19 numbers into a probability. It retrains on every completed game since 2013 each time the job runs, so last night&apos;s
          results are already in today&apos;s predictions.
        </p>
      </Block>

      <Block title="The data">
        <p>
          Results and shot-quality statistics come from the open <a href={DATASET}>jjerlee/nhl-analytics</a> dataset on Hugging
          Face, which refreshes once a day. The schedule and the most recent scores come from the NHL&apos;s public API, so
          ratings and rest days stay current between dataset updates. Pre-game moneylines come from the same dataset and from
          the NHL&apos;s partner odds feed. On game day the slate also shows the price on Kalshi, a prediction market, once that
          game has traded at least 1,000 contracts and both teams are quoted within two cents. It is stored separately from the
          moneyline and scored as a second benchmark, because the moneyline feed misses about four games in ten.
        </p>
        <p>
          Who dressed for each game, and how many points each skater had, comes from the same dataset&apos;s player table. Who is
          out tonight comes from ESPN&apos;s injury report, read each hour.
        </p>
        <p>
          Two things in the data needed care. About one in six odds rows was captured after puck drop, and those in-game prices
          look far better than any real forecast, so only prices quoted before the start are used. The shots and hits columns in
          the team box scores are unusable, as are its power-play columns, so the model relies on goals and the expected-goal
          measures. The player table has no rows for 2023-24, so that season carries no lineup information.
        </p>
      </Block>

      <Block title="The 19 inputs">
        <p>
          Every input is the home team&apos;s value minus the away team&apos;s, apart from the two back-to-back flags and the two
          about the game itself. The form statistics are each measured twice, over a team&apos;s <strong>last 10 games</strong>{" "}
          and its <strong>last 40 games</strong>, so the model sees both a hot streak and the longer trend.
        </p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[520px] text-sm leading-6">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">Input</th>
                <th className="px-4 py-2.5 text-right font-medium">Count</th>
                <th className="px-4 py-2.5 font-medium">What it measures</th>
              </tr>
            </thead>
            <tbody>
              {INPUTS.map(([name, n, what]) => (
                <tr key={name} className="border-b border-line align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-ink">{name}</td>
                  <td className="tnum px-4 py-2.5 text-right">{n}</td>
                  <td className="px-4 py-2.5">{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Every input uses only games that started earlier than the one being predicted. A test in the code base changes a
          game&apos;s result and checks that the game&apos;s own inputs do not move.
        </p>
      </Block>

      <Block title="Lineup strength">
        <p>
          Team statistics describe the team that played last week. They say nothing about a top scorer who was hurt yesterday,
          or one who returns tonight. Lineup strength is the one input built from players instead of teams.
        </p>
        <p>
          Each skater gets a value: his points per game over his last 82 games, pulled toward a replacement-level 0.25 until he
          has played enough to judge. A lineup&apos;s strength is the sum over its 18 skaters. In the history the model learns
          from, a team&apos;s lineup is the one it dressed in its previous game, which is always known before puck drop.
        </p>
        <p>
          For tonight&apos;s games the job goes one step further. It starts from the last game&apos;s lineup, removes anyone
          ESPN&apos;s injury report lists as out, on injured reserve or suspended, and fills the gaps with regulars who sat out
          last time. Players listed as day-to-day stay in, since they often dress. The slate names the regulars each team is
          missing.
        </p>
        <p>
          It is a blunt measure. Points flatter forwards over defencemen and say nothing about goalies. It still improved the
          backtest more than anything else tried, from 0.6658 to 0.6644, with all of the gain holding up on the games the
          market priced. Live predictions have used it since December 22, 2026. Earlier live rows came from the first
          version of the model and stay exactly as they were published.
        </p>
      </Block>

      <Block title="The Elo rating">
        <p>
          Elo is the rating system used in chess. Every team starts at 1500. After each game the winner takes points from the
          loser, and the size of the transfer depends on how surprising the result was: beating a much stronger team moves the
          ratings a lot, beating a weak one barely moves them.
        </p>
        <p>This version has four adjustments for hockey:</p>
        <ul className="grid list-disc gap-1.5 pl-5">
          <li><strong>Home ice</strong> is worth 40 rating points when working out who was expected to win.</li>
          <li><strong>Margin of victory</strong> counts. A three-goal win moves ratings more than a one-goal win, with shrinking returns for blowouts and a discount when the favourite runs up the score.</li>
          <li><strong>Playoff games</strong> move ratings 1.5 times as much as regular-season games.</li>
          <li><strong>Each new season</strong> a team keeps 70% of its distance from 1500, since rosters change over the summer.</li>
        </ul>
        <p>
          Ratings move slowly on purpose. Single hockey games are noisy, so each one nudges the rating by only a few points. Elo
          alone picks 58.6% of winners in the backtest, which is most of what the full model achieves.
        </p>
      </Block>

      <Block title="From inputs to a probability">
        <p>
          Missing values are filled with the median, each input is rescaled so they are all on the same footing, and a
          regularised logistic regression weighs them. Regularisation holds the weights close to zero unless the data strongly
          supports them, which matters when a sport is this close to a coin flip.
        </p>
        <p>These are the weights the model is using right now:</p>
        <Suspense fallback={<p className="text-sm">Loading the current weights…</p>}>
          <Weights />
        </Suspense>
        <p>
          Read the chart with one caution. Several inputs measure nearly the same thing, such as expected-goal difference and
          expected-goal share, so the model splits credit between them and an individual weight can end up small or even
          negative. The group as a whole is what carries the signal. The clearest weights are the ones with no near-duplicate:
          Elo, and the back-to-back flags, where a tired away team helps the home side and a tired home team hurts it.
        </p>
      </Block>

      <Block title="How it was tested">
        <p>
          Before going live the model was tested walk-forward. For each season from 2017-18 on, it was trained only on earlier
          seasons and then asked to predict that season. That gives more than 12,000 predictions on games it had never seen, which is the
          backtest shown on the <Link href="/history?source=backtest">history page</Link>.
        </p>
        <p>
          The main score is <strong>log loss</strong>, which rewards honest probabilities and not just picking winners. Saying 90%
          and being wrong costs far more than saying 55% and being wrong. Lower is better, and a coin flip scores 0.6931.
        </p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="tnum w-full min-w-[440px] text-sm leading-6">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">Approach</th>
                <th className="px-4 py-2.5 text-right font-medium">Log loss</th>
                <th className="px-4 py-2.5 text-right font-medium">Winners picked</th>
              </tr>
            </thead>
            <tbody>
              {TESTED.map(([name, ll, acc, shipped]) => (
                <tr key={name} className={`border-b border-line last:border-0 ${shipped ? "font-medium text-ink" : ""}`}>
                  <td className="px-4 py-2.5">{name}</td>
                  <td className="px-4 py-2.5 text-right">{ll}</td>
                  <td className="px-4 py-2.5 text-right">{acc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          The gradient-boosted model is the more powerful method on paper, and it scored worse on the same splits. There is not
          enough signal in a hockey game for the extra flexibility to pay off, so the simpler model ships.
        </p>
        <p>
          <strong>Against the betting market</strong>, on the 2,700 or so backtest games with a pre-game moneyline, the market
          scores 0.6687 and the model 0.6722. The market picked 58.0% of winners on those games and the model 57.3%. The market
          is sharper, which is expected: it prices in everything listed under what the model does not know. The home page
          tracks that gap on live games.
        </p>
        <p>
          A harder test asks whether the model knows anything the market does not. Blend the two and let the data choose the
          weights: the market gets 0.89 and the model 0.09. Before lineup strength was added the model&apos;s share was 0.05.
          So the honest reading is that the market already contains nearly everything the model has to say.
        </p>
        <p>
          <strong>How long until the live record means something?</strong> The model trails the market by about 0.004 of log
          loss a game, while a single game swings the comparison by about 0.09 either way. A gap that small needs roughly 2,600
          priced games to stand clear of chance, which is two full seasons. Until then a good or bad month on the home page is
          mostly luck, and the page says so beside the numbers.
        </p>
      </Block>

      <Block title="What was tried and left out">
        <p>
          Each idea below was added to the model and run through the same walk-forward test. None moved the log loss by more
          than the noise between seasons, so none ships. The figures are the change in log loss; negative is better, and
          anything inside about 0.0005 either way is indistinguishable from nothing.
        </p>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="tnum w-full min-w-[520px] text-sm leading-6">
            <thead className="text-left text-xs text-ink-2">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-medium">Idea</th>
                <th className="px-4 py-2.5 text-right font-medium">Change</th>
                <th className="px-4 py-2.5 font-medium">What happened</th>
              </tr>
            </thead>
            <tbody>
              {REJECTED.map(([name, change, what]) => (
                <tr key={name} className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-2.5 font-medium text-ink">{name}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right">{change}</td>
                  <td className="px-4 py-2.5">{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          The goalie result deserves a note, because the starting goalie is the first thing most people would add. A rating of
          the goalie who actually started helped a little, and the model would use it if it could. But the NHL&apos;s public
          feed does not name the starter before the game, and a guess made in the morning from recent starts was worth nothing.
        </p>
      </Block>

      <Block title="What it does not know">
        <ul className="grid list-disc gap-1.5 pl-5">
          <li><strong>The starting goalie.</strong> Goaltending enters only as a team&apos;s recent average, so a backup starting tonight is invisible.</li>
          <li><strong>Late scratches and game-time decisions.</strong> The injury report covers players already ruled out. Someone scratched an hour before the game, or a trade made that afternoon, is missed.</li>
          <li><strong>How much a missing player matters beyond his points.</strong> A shutdown defenceman counts for little in lineup strength.</li>
          <li><strong>Motivation.</strong> A team resting players before the playoffs looks the same as any other.</li>
        </ul>
        <p>
          Hockey also has a low ceiling. Goals are rare and bounces decide games, so a good public model lands near 59% and
          nobody reliably beats the market. Treat the probabilities as a well-calibrated baseline, not as betting advice.
        </p>
      </Block>

      <Block title="Each day">
        <p>
          A scheduled job runs every hour. It grades any games that have finished, retrains the model on every completed game,
          reads the injury report, predicts today&apos;s and tomorrow&apos;s games, and records the latest market and Kalshi
          prices. A prediction can update until the
          scheduled start. After that the database refuses the write, so nothing on the{" "}
          <Link href="/history">history page</Link> was edited after the fact.
        </p>
        <p>
          The code is on <a href={REPO}>GitHub</a> and the trained model is published to{" "}
          <a href={HF_MODEL}>Hugging Face</a> after each run.
        </p>
      </Block>
    </main>
  );
}
