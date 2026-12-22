CREATE TABLE IF NOT EXISTS predictions (
  game_id            bigint PRIMARY KEY,
  season             integer NOT NULL,
  game_type          integer NOT NULL,           -- 2 regular season, 3 playoffs
  game_date          date NOT NULL,              -- local (Eastern) date of the game
  start_utc          timestamptz NOT NULL,
  home               text NOT NULL,
  away               text NOT NULL,
  p_home             double precision NOT NULL,  -- model P(home wins), OT/SO included
  elo_diff           double precision,
  model_version      text NOT NULL,
  source             text NOT NULL,              -- 'live' or 'backtest'
  predicted_at       timestamptz NOT NULL,
  market_p_home      double precision,           -- vig-free two-way moneyline
  market_quoted_utc  timestamptz,
  home_score         integer,
  away_score         integer,
  overtime           boolean,
  home_win           boolean,
  settled_at         timestamptz
);
-- Kalshi's price for the same game, kept apart from the sportsbook line above.
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS kalshi_p_home double precision;
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS kalshi_quoted_utc timestamptz;
-- Why the model picked this side: log-odds added for the home team by each group of
-- inputs, plus the regulars each team is missing. Null for backtest and older rows.
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS drivers jsonb;
CREATE INDEX IF NOT EXISTS predictions_start_idx ON predictions (start_utc);
CREATE INDEX IF NOT EXISTS predictions_date_idx ON predictions (game_date);

CREATE TABLE IF NOT EXISTS model_runs (
  id             bigserial PRIMARY KEY,
  run_at         timestamptz NOT NULL DEFAULT now(),
  model_version  text NOT NULL,
  n_train        integer NOT NULL,
  trained_through date NOT NULL,
  n_predicted    integer NOT NULL,
  n_settled      integer NOT NULL,
  coefficients   jsonb NOT NULL
);

-- The game-day email (web/scripts/send-slate.mjs): one row per day sent, so it goes out once.
CREATE TABLE IF NOT EXISTS slate_emails (
  day           date PRIMARY KEY,
  sent_at       timestamptz NOT NULL DEFAULT now(),
  broadcast_id  text
);
-- Signup rate limit (web/lib/subscribe.ts): a keyed hash of the visitor's address, never the address.
CREATE TABLE IF NOT EXISTS signup_attempts (
  visitor  text NOT NULL,
  at       timestamptz NOT NULL DEFAULT now()
);
