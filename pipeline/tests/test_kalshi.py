"""Kalshi prices: matched to the right game, thin or started games skipped."""
from datetime import date

import pandas as pd

from nhlpred import data


def _market(event, team, bid, ask, volume):
    return {"ticker": f"{event}-{team}", "yes_bid_dollars": f"{bid:.4f}", "yes_ask_dollars": f"{ask:.4f}",
            "volume_fp": f"{volume:.2f}"}


def _games():
    start = pd.Timestamp("2026-12-16T00:00:00Z")
    return pd.DataFrame([
        {"game_id": 1, "game_date": date(2026, 12, 15), "start_utc": start, "home": "CBJ", "away": "CAR"},
        {"game_id": 2, "game_date": date(2026, 12, 15), "start_utc": start, "home": "NJD", "away": "NYR"},
        {"game_id": 3, "game_date": date(2026, 12, 15), "start_utc": start, "home": "PIT", "away": "TBL"},
        {"game_id": 4, "game_date": date(2026, 12, 15), "start_utc": start, "home": "DET", "away": "LAK"},
    ])


MARKETS = [
    _market("KXNHLGAME-26DEC15CARCBJ", "CAR", 0.70, 0.71, 17000),
    _market("KXNHLGAME-26DEC15CARCBJ", "CBJ", 0.29, 0.30, 3000),
    _market("KXNHLGAME-26DEC15NYRNJ", "NJ", 0.69, 0.70, 900),   # Kalshi says NJ, the NHL says NJD
    _market("KXNHLGAME-26DEC15NYRNJ", "NYR", 0.30, 0.31, 200),
    _market("KXNHLGAME-26DEC15TBPIT", "TB", 0.54, 0.58, 9000),  # 4 cent spread
    _market("KXNHLGAME-26DEC15TBPIT", "PIT", 0.44, 0.45, 9000),
    _market("KXNHLGAME-26DEC16LADET", "LA", 0.48, 0.49, 9000),  # same teams, another day
    _market("KXNHLGAME-26DEC16LADET", "DET", 0.50, 0.51, 9000),
]


def test_prices_home_team_and_skips_thin_markets():
    quoted = pd.Timestamp("2026-12-15T20:00:00Z")
    out = data.kalshi_prices(MARKETS, _games(), quoted).set_index("game_id")
    assert list(out.index) == [1, 2]  # the wide spread and the other day's game are left out
    assert abs(out.loc[1, "kalshi_p_home"] - 0.295) < 1e-9  # Columbus, the home team
    assert abs(out.loc[2, "kalshi_p_home"] - 0.695) < 1e-9


def test_low_volume_game_is_skipped(monkeypatch):
    monkeypatch.setattr(data, "KALSHI_MIN_VOLUME", 5000)
    out = data.kalshi_prices(MARKETS, _games(), pd.Timestamp("2026-12-15T20:00:00Z"))
    assert list(out["game_id"]) == [1]


def test_started_game_is_never_priced():
    out = data.kalshi_prices(MARKETS, _games(), pd.Timestamp("2026-12-16T00:00:00Z"))
    assert out.empty
