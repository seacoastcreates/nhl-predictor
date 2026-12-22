"""Lineup strength: built from earlier games only, and adjusted for the injury report."""
import numpy as np
import pandas as pd

from nhlpred import data, model
from nhlpred.features import FEATURES, build_features, expected_lineups


def _games(n=3):
    start = pd.Timestamp("2026-10-01T23:00:00Z")
    return pd.DataFrame([
        {"game_id": i + 1, "season": 20262027, "game_type": 2, "start_utc": start + pd.Timedelta(days=2 * i),
         "home": "AAA", "away": "BBB", "home_score": 3.0, "away_score": 2.0, "home_win": 1.0}
        for i in range(n)
    ])


def _skaters(games, star_points=2.0, star_plays=lambda game_id: True):
    rows = []
    for g in games.itertuples():
        for team in ("AAA", "BBB"):
            for k in range(18):
                star = team == "AAA" and k == 0
                if star and not star_plays(g.game_id):
                    continue
                rows.append({"game_id": g.game_id, "team": team, "player_id": (1000 if team == "AAA" else 2000) + k,
                             "player_name": "S. Star" if star else f"{team[0]}. Skater{k}",
                             "points": star_points if star else 0.0})
    return pd.DataFrame(rows)


def test_roster_uses_the_previous_game_only():
    games = _games()
    low = data_roster(games, _skaters(games, star_points=0.0))
    # change what the star did in the last game: that game's own roster value must not move
    sk = _skaters(games)
    sk.loc[(sk["game_id"] == 3) & (sk["player_id"] == 1000), "points"] = 9.0
    a, b = data_roster(games, _skaters(games)), data_roster(games, sk)
    assert np.isnan(a["home_roster"].iloc[0])           # no earlier game to go on
    assert a["home_roster"].iloc[2] == b["home_roster"].iloc[2]
    assert a["home_roster"].iloc[2] > low["home_roster"].iloc[2]


def data_roster(games, skaters):
    from nhlpred.features import add_roster
    return add_roster(games, skaters).sort_values("game_id").reset_index(drop=True)


def test_injured_star_lowers_the_expected_lineup():
    games = _games()
    sk = _skaters(games)
    full = expected_lineups(games, sk, ["AAA", "BBB"])
    hurt = expected_lineups(games, sk, ["AAA", "BBB"], {"AAA": {data.player_key("S. Star")}})
    assert hurt["AAA"]["strength"] < full["AAA"]["strength"]
    assert [p["name"] for p in hurt["AAA"]["out"]] == ["S. Star"]
    assert hurt["BBB"]["strength"] == full["BBB"]["strength"] and hurt["BBB"]["out"] == []


def test_returning_regular_fills_the_gap():
    games = _games(8)
    # the star dressed for every game but the last one, and is not on the injury report
    sk = _skaters(games, star_plays=lambda game_id: game_id != 8)
    back = expected_lineups(games, sk, ["AAA"])["AAA"]
    assert back["out"] == []
    listed = expected_lineups(games, sk, ["AAA"], {"AAA": {"s star"}})["AAA"]
    assert listed["strength"] < back["strength"] and listed["out"][0]["name"] == "S. Star"


def test_injury_report_keeps_only_players_who_are_out():
    payload = {"injuries": [{"displayName": "Tampa Bay Lightning", "injuries": [
        {"status": "Out", "athlete": {"shortName": "Y. Gourde"}},
        {"status": "Day-To-Day", "athlete": {"shortName": "B. Point"}},
        {"status": "Injured Reserve", "athlete": {"firstName": "Émil", "lastName": "Lilleberg"}},
    ]}, {"displayName": "Not A Team", "injuries": [{"status": "Out", "athlete": {"shortName": "X. Y"}}]}]}
    assert data.injuries_out(payload) == {"TBL": {"y gourde", "e lilleberg"}}


def test_explanation_adds_up_to_the_prediction():
    games = data.load_games().tail(2500).reset_index(drop=True)
    feats = build_features(games, data.load_skaters())
    feats = feats[feats["home_gd_10"].notna() & feats["away_gd_10"].notna()]
    fitted = model.fit("logit", feats)
    sample = feats.tail(50)
    p = model.predict("logit", fitted, sample)
    total = np.array([sum(d.values()) for d in model.explain(fitted, sample)])
    assert np.allclose(1 / (1 + np.exp(-total)), p, atol=1e-3)
    assert "roster_diff" in FEATURES
