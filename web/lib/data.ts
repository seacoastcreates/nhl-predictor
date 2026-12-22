import postgres from "postgres";
import { cacheLife } from "next/cache";

const url = process.env.DATABASE_URL ?? "";
const local = /localhost|127\.0\.0\.1/.test(url);
export const sql = postgres(url, { ssl: local ? false : "require", max: 3, prepare: false, idle_timeout: 20 });

export type Game = {
  game_id: string;
  game_date: string;
  time_et: string;
  home: string;
  away: string;
  p_home: number;
  market_p_home: number | null;
  kalshi_p_home: number | null;
  home_score: number | null;
  away_score: number | null;
  overtime: boolean | null;
  home_win: boolean | null;
  started: boolean;
  source: "live" | "backtest";
  drivers: Drivers | null;
};

/** Log-odds each group of inputs adds for the home team, plus the regulars each side is missing. */
export type Drivers = {
  rating: number; form10: number; form40: number; goalie: number; rest: number; lineup: number; home: number;
  out?: { home: string[]; away: string[] };
};

export type Record = {
  n: number;
  accuracy: number | null;
  log_loss: number | null;
  n_market: number;
  model_ll_mkt: number | null;
  market_ll: number | null;
  market_acc: number | null;
  model_acc_mkt: number | null;
  // Model minus market log loss per game, and the standard error of that mean.
  gap_mkt: number | null;
  gap_mkt_se: number | null;
  // The same comparison against Kalshi's pre-game price.
  n_kalshi: number;
  model_ll_kal: number | null;
  kalshi_ll: number | null;
  gap_kal: number | null;
  gap_kal_se: number | null;
};

export type SeasonRow = { season: number; n: number; model: number; baseline: number; market: number | null };
export type CalRow = { predicted: number; actual: number; n: number };

const GAME_COLS = sql`
  game_id::text, to_char(game_date, 'YYYY-MM-DD') AS game_date,
  to_char(start_utc AT TIME ZONE 'America/New_York', 'FMHH12:MI AM') AS time_et,
  home, away, p_home, market_p_home, kalshi_p_home, home_score, away_score, overtime, home_win,
  start_utc <= now() AS started, source, drivers`;

// Log loss of the home-win probability column `p` against the result.
const ll = (p: ReturnType<typeof sql>) =>
  sql`-avg(CASE WHEN home_win THEN ln(${p}) ELSE ln(1 - ${p}) END)`;

// One game's log loss for the home-win probability column `p`.
const loss = (p: ReturnType<typeof sql>) => sql`-(CASE WHEN home_win THEN ln(${p}) ELSE ln(1 - ${p}) END)`;
// Mean and standard error of the model's per-game log loss minus a benchmark's, on games the benchmark priced.
const gap = (bench: ReturnType<typeof sql>) => sql`avg(${loss(sql`p_home`)} - ${loss(bench)})`;
const gapSe = (bench: ReturnType<typeof sql>) =>
  sql`stddev_samp(${loss(sql`p_home`)} - ${loss(bench)}) / sqrt(nullif(count(${bench}), 0))`;

type Where = postgres.Fragment;

async function record(where: Where): Promise<Record> {
  const [r] = await sql<Record[]>`
    SELECT count(*)::int AS n,
           avg(((p_home > 0.5) = home_win)::int)::float AS accuracy,
           ${ll(sql`p_home`)}::float AS log_loss,
           count(market_p_home)::int AS n_market,
           (${ll(sql`p_home`)} FILTER (WHERE market_p_home IS NOT NULL))::float AS model_ll_mkt,
           (${ll(sql`market_p_home`)} FILTER (WHERE market_p_home IS NOT NULL))::float AS market_ll,
           (avg(((market_p_home > 0.5) = home_win)::int) FILTER (WHERE market_p_home IS NOT NULL))::float AS market_acc,
           (avg(((p_home > 0.5) = home_win)::int) FILTER (WHERE market_p_home IS NOT NULL))::float AS model_acc_mkt,
           (${gap(sql`market_p_home`)})::float AS gap_mkt,
           (${gapSe(sql`market_p_home`)})::float AS gap_mkt_se,
           count(kalshi_p_home)::int AS n_kalshi,
           (${ll(sql`p_home`)} FILTER (WHERE kalshi_p_home IS NOT NULL))::float AS model_ll_kal,
           (${ll(sql`kalshi_p_home`)} FILTER (WHERE kalshi_p_home IS NOT NULL))::float AS kalshi_ll,
           (${gap(sql`kalshi_p_home`)})::float AS gap_kal,
           (${gapSe(sql`kalshi_p_home`)})::float AS gap_kal_se
    FROM predictions WHERE home_win IS NOT NULL AND ${where}`;
  return r;
}

export async function getDashboard() {
  "use cache";
  cacheLife("minutes");

  const [slate, recent, live, backtest, seasons, calibration, runs] = await Promise.all([
    sql<Game[]>`
      WITH d AS (
        SELECT coalesce(
          (SELECT min(game_date) FROM predictions WHERE source = 'live' AND home_win IS NULL),
          (SELECT max(game_date) FROM predictions WHERE source = 'live')) AS day)
      SELECT ${GAME_COLS} FROM predictions, d
      WHERE source = 'live' AND game_date = d.day ORDER BY start_utc, game_id`,
    sql<Game[]>`
      SELECT ${GAME_COLS} FROM predictions WHERE home_win IS NOT NULL
      ORDER BY start_utc DESC, game_id DESC LIMIT 12`,
    record(sql`source = 'live'`),
    record(sql`source = 'backtest'`),
    sql<SeasonRow[]>`
      SELECT season, count(*)::int AS n,
             ${ll(sql`p_home`)}::float AS model,
             ${ll(sql`0.54`)}::float AS baseline,
             CASE WHEN count(market_p_home) >= 100
               THEN (${ll(sql`market_p_home`)} FILTER (WHERE market_p_home IS NOT NULL))::float END AS market
      FROM predictions WHERE home_win IS NOT NULL GROUP BY season ORDER BY season`,
    sql<CalRow[]>`
      SELECT avg(p_home)::float AS predicted, avg(home_win::int)::float AS actual, count(*)::int AS n
      FROM predictions WHERE home_win IS NOT NULL
      GROUP BY floor(p_home * 20) HAVING count(*) >= 40 ORDER BY 1`,
    sql<{ run_at: string; n_train: number; trained_through: string }[]>`
      SELECT to_char(run_at AT TIME ZONE 'America/New_York', 'Mon FMDD, FMHH12:MI AM') AS run_at,
             n_train, to_char(trained_through, 'Mon FMDD, YYYY') AS trained_through
      FROM model_runs ORDER BY id DESC LIMIT 1`,
  ]);

  return { slate: [...slate], recent: [...recent], live, backtest, seasons: [...seasons],
           calibration: [...calibration], run: runs[0] ?? null };
}

export const HISTORY_PAGE_SIZE = 50;
export type HistoryFilter = { source: "live" | "backtest" | null; season: number | null; team: string | null; page: number };

/** Every locked prediction (the game has started), newest first, with the record for the same filter. */
export async function getHistory(f: HistoryFilter) {
  "use cache";
  cacheLife("minutes");

  const where = sql`start_utc <= now()
    ${f.source ? sql`AND source = ${f.source}` : sql``}
    ${f.season ? sql`AND season = ${f.season}` : sql``}
    ${f.team ? sql`AND (home = ${f.team} OR away = ${f.team})` : sql``}`;

  const [rows, counts, rec, seasons, teams] = await Promise.all([
    sql<Game[]>`
      SELECT ${GAME_COLS} FROM predictions WHERE ${where}
      ORDER BY start_utc DESC, game_id DESC
      LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(f.page - 1) * HISTORY_PAGE_SIZE}`,
    sql<{ total: number }[]>`SELECT count(*)::int AS total FROM predictions WHERE ${where}`,
    record(where),
    sql<{ season: number }[]>`SELECT DISTINCT season FROM predictions ORDER BY season DESC`,
    sql<{ team: string }[]>`SELECT DISTINCT home AS team FROM predictions ORDER BY 1`,
  ]);

  return { rows: [...rows], total: counts[0].total, record: rec,
           seasons: seasons.map((r) => r.season), teams: teams.map((r) => r.team) };
}

export const PAPER_STAKE = 100; // dollars per game
export const PAPER_BIG_GAP = 0.05;
const PAPER_FEE = 0.07; // Kalshi's taker fee: 7% of price x (1 - price), per contract

export type PaperBet = {
  game_id: string;
  game_date: string;
  home: string;
  away: string;
  side: string;
  model_p: number;
  price: number;
  won: boolean | null;
  pnl: number | null;
};
export type PaperSummary = { n: number; wins: number; pnl: number; n_big: number; wins_big: number; pnl_big: number; open: number };

/**
 * A paper bet on every live game that had a Kalshi price: back whichever team the model
 * rates higher than Kalshi does, at Kalshi's last pre-game price plus the trading fee.
 */
export async function getPaperBets() {
  "use cache";
  cacheLife("minutes");

  const bets = sql`
    SELECT *, CASE WHEN won THEN ${PAPER_STAKE}::float8 * (1 / cost - 1) WHEN NOT won THEN -(${PAPER_STAKE}::float8) END AS pnl
    FROM (
      SELECT *, price + ${PAPER_FEE}::float8 * price * (1 - price) AS cost, (side_home = home_win) AS won
      FROM (
        SELECT game_id, game_date, start_utc, home, away, home_win,
               p_home > kalshi_p_home AS side_home,
               abs(p_home - kalshi_p_home) AS gap,
               CASE WHEN p_home > kalshi_p_home THEN p_home ELSE 1 - p_home END AS model_p,
               CASE WHEN p_home > kalshi_p_home THEN kalshi_p_home ELSE 1 - kalshi_p_home END AS price
        FROM predictions
        WHERE source = 'live' AND kalshi_p_home IS NOT NULL AND start_utc <= now()
      ) a
    ) b`;

  const [rows, summary] = await Promise.all([
    sql<PaperBet[]>`
      SELECT game_id::text, to_char(game_date, 'YYYY-MM-DD') AS game_date, home, away,
             CASE WHEN side_home THEN home ELSE away END AS side,
             model_p::float AS model_p, price::float AS price, won, pnl::float AS pnl
      FROM (${bets}) t ORDER BY start_utc DESC, game_id DESC LIMIT 25`,
    sql<PaperSummary[]>`
      SELECT count(won)::int AS n,
             count(*) FILTER (WHERE won)::int AS wins,
             coalesce(sum(pnl), 0)::float AS pnl,
             count(won) FILTER (WHERE gap >= ${PAPER_BIG_GAP}::float8)::int AS n_big,
             count(*) FILTER (WHERE won AND gap >= ${PAPER_BIG_GAP}::float8)::int AS wins_big,
             coalesce(sum(pnl) FILTER (WHERE gap >= ${PAPER_BIG_GAP}::float8), 0)::float AS pnl_big,
             count(*) FILTER (WHERE won IS NULL)::int AS open
      FROM (${bets}) t`,
  ]);
  return { rows: [...rows], summary: { ...summary[0] } };
}

export type ModelRun = { run_at: string; n_train: number; trained_through: string; coefficients: { [k: string]: number } };

/** The most recent training run, with the fitted weights. */
export async function getModelRun(): Promise<ModelRun | null> {
  "use cache";
  cacheLife("minutes");

  const rows = await sql<ModelRun[]>`
    SELECT to_char(run_at AT TIME ZONE 'America/New_York', 'Mon FMDD, FMHH12:MI AM') AS run_at,
           n_train, to_char(trained_through, 'Mon FMDD, YYYY') AS trained_through, coefficients
    FROM model_runs ORDER BY id DESC LIMIT 1`;
  return rows[0] ? { ...rows[0] } : null;
}
