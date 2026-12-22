# Open Net

NHL win probabilities, published before every game and scored in public.

A model retrains each morning on every NHL game since 2013, predicts the day's slate,
and is graded against the final score, the betting market and Kalshi. Live site:
https://nhl.36dunes.com

## How it fits together

```
GitHub Actions (4 runs a day)            Neon Postgres            Next.js on Vercel
  download dataset + NHL schedule   ->   predictions table   ->   slate, track record,
  settle, retrain, predict, odds         model_runs table         calibration, backtest
  push model to Hugging Face
```

- `pipeline/nhlpred/data.py` loads the [jjerlee/nhl-analytics](https://huggingface.co/datasets/jjerlee/nhl-analytics)
  dataset (MIT), the NHL schedule API and the pre-game moneyline.
  It also reads Kalshi's public API for the day's games (`load_kalshi_market`); that
  price is shown on the slate and stored in its own column, apart from the moneyline.
- `pipeline/nhlpred/features.py` builds pre-game features: margin-adjusted Elo, rolling
  10- and 40-game form (goal difference, expected-goal share, high-danger share,
  goaltending above expected), rest and back-to-backs, and `roster_diff`: the strength of
  the lineup each team is expected to dress (each skater's points per game over his last
  82 games, summed). History uses the lineup from the team's previous game; tonight's
  games start from that and drop anyone ESPN's injury report lists as out.
- `pipeline/nhlpred/backtest.py` runs the walk-forward evaluation.
- `pipeline/nhlpred/daily.py` is the scheduled job. `db.py` holds the write rules.
  Each prediction is stored with its reasons (`drivers`): the log-odds each group of
  inputs adds, and the regulars each team is missing.
- `web/` is the site. `web/scripts/send-slate.mjs` emails the day's slate to subscribers
  once per game day (double opt-in signup on the home page, sent through Resend).

## Results

Walk-forward backtest, 2017-18 onward: each season predicted by a model trained only
on earlier seasons (about 12,200 games; the figures move slightly as the dataset updates).

| | Log loss | Accuracy |
|---|---|---|
| Always the home-win rate | 0.6905 | 53.7% |
| Elo only | 0.6702 | 58.5% |
| Gradient boosting (LightGBM) | 0.6676 | 58.9% |
| Logistic regression, v1 (no lineup strength) | 0.6658 | 58.9% |
| **Logistic regression, v2 (shipped 2026-12-22)** | **0.6644** | **59.2%** |

On the 2,700 or so games with a pre-game moneyline, the market scores 0.6687 and the
model 0.6722. The market is sharper, as expected; the site tracks the gap going forward.

Blending the two and letting the data pick the weights gives the market 0.89 and the
model 0.09 (0.05 before lineup strength). The market already contains nearly everything
the model knows. At a gap of about 0.004 a game it takes roughly 2,600 priced games for
the live record to say anything, and the site states that beside the live numbers.

### Tried and left out

Each was added to v1 and run through the same walk-forward test. Change in log loss;
anything inside about 0.0005 is noise.

| Idea | Change | Note |
|---|---|---|
| Starting goalie, known in advance | -0.0005 | The NHL feed does not name the starter before the game |
| Starting goalie, guessed from recent starts | +0.0002 | |
| Special teams (power-play goals, penalty minutes) | -0.0002 | Goal difference already covers it |
| Shot share | 0.0000 | Expected goals already cover it |
| Travel distance and time zones | +0.0001 | |
| Tuned Elo constants (60 combinations) | -0.0001 | Best settings differed between early and late seasons |

## Things the data taught me

- About one in six odds rows in the dataset was captured after puck drop. Those
  in-game lines "predict" at 79% accuracy, so they are filtered out, and the daily job
  reads the odds feed directly to capture prices before the game.
- The `shots` and `hits` columns in the team box scores are not usable (they average
  about 3 a game), so the model relies on goals and the expected-goal measures.
- The team box scores' power-play columns are unusable too (0.06 goals a game). Power-play
  goals, shots and lineups come from the player table instead, which has no rows for 2023-24.
- The dataset publishes once a day, so last night's scores are filled in from the NHL
  API to keep ratings and rest days current.

## Guarantees

- A prediction can change until the scheduled start. After that the upsert's `WHERE`
  clause refuses the write.
- Backtest rows are labelled `backtest` and never count toward the live record.
- `pipeline/tests/test_no_leakage.py` checks that a game's features do not move when
  that game's own result is changed.

## Run it

```bash
uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -e pipeline pytest
.venv/bin/python -m nhlpred.backtest                 # prints the table above
DATABASE_URL=postgresql://localhost/nhlpred_dev .venv/bin/python -m nhlpred.daily --seed
cd web && echo 'DATABASE_URL=postgresql://localhost/nhlpred_dev' > .env.local && npm run dev
```

Not betting advice.
