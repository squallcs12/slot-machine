"""Spin endpoint, driven only through the HTTP API.

Reel stops are forced with a patched RNG so every expected payout below can be
checked by hand against the reel strips in game/config.py. Bet is 100 minor
units unless stated, so the line bet is 5.
"""

from collections.abc import Callable

import pytest
from rest_framework.test import APIClient

Spin = Callable[..., dict]


def test_illustration_window_pays_three_aces(spin: Spin) -> None:
    # The window in the spec's illustration is every reel stopped at index 0.
    body = spin([0, 0, 0, 0, 0])

    assert body["window"] == [
        ["SEVEN", "BELL", "A", "K", "Q"],
        ["BELL", "A", "K", "J", "A"],
        ["A", "CHERRY", "Q", "A", "J"],
    ]
    assert body["bet"] == 100
    assert body["line_bet"] == 5
    assert body["stops"] == [0, 0, 0, 0, 0]
    # Line 5 (rows 2,1,0,1,2): A A A J ... -> 3 x A = 2 x line bet.
    assert body["line_wins"] == [
        {"line": 5, "symbol": "A", "count": 3, "payout": 10, "positions": [[2, 0], [1, 1], [0, 2]]}
    ]
    assert body["scatter"] == {"count": 0, "payout": 0, "positions": []}
    assert body["total_win"] == 10


def test_five_sevens_on_top_line(spin: Spin) -> None:
    body = spin([0, 8, 3, 7, 6])

    assert body["window"][0] == ["SEVEN"] * 5
    assert [(w["line"], w["symbol"], w["count"], w["payout"]) for w in body["line_wins"]] == [
        (2, "SEVEN", 5, 2500),
        (8, "SEVEN", 3, 50),  # runs may start after reel 1: reels 2-4 of line 8
        (14, "SEVEN", 3, 50),  # reels 3-5 of line 14
    ]
    assert body["total_win"] == 2600


def test_a_run_may_start_after_reel_one(spin: Spin) -> None:
    # Line 1 is the middle row: BELL A SEVEN SEVEN SEVEN. Nothing matches on reels 1-2, but
    # the three SEVENs on reels 3-5 are a run of 3: 10 x line bet (5) = 50.
    body = spin([0, 0, 2, 6, 5])

    assert body["window"][1] == ["BELL", "A", "SEVEN", "SEVEN", "SEVEN"]
    first = next(w for w in body["line_wins"] if w["line"] == 1)
    assert first == {
        "line": 1,
        "symbol": "SEVEN",
        "count": 3,
        "payout": 50,
        "positions": [[1, 2], [1, 3], [1, 4]],
    }


def test_wilds_substitute_and_pay_the_best_interpretation(spin: Spin) -> None:
    # Top row is all WILD; a WILD-only line pays as the top symbol (SEVEN).
    body = spin([7, 6, 8, 8, 9])

    wins = {w["line"]: (w["symbol"], w["count"], w["payout"]) for w in body["line_wins"]}
    assert wins == {
        2: ("SEVEN", 5, 2500),  # W W W W W
        5: ("A", 3, 10),  # A A W J A
        6: ("Q", 4, 25),  # W W Q Q A
        7: ("Q", 3, 5),  # run starts on reel 3
        8: ("SEVEN", 3, 50),  # run starts on reel 2
        10: ("Q", 3, 5),  # run starts on reel 2
        14: ("A", 3, 10),  # W A W J W
        16: ("J", 3, 5),  # run starts on reel 3
        18: ("K", 5, 100),  # W W K W W
        20: ("SEVEN", 3, 50),  # W SEVEN W Q W
    }
    assert body["total_win"] == 2760


def test_strips_wrap_around(spin: Spin) -> None:
    body = spin([14, 14, 14, 14, 14])

    assert body["window"][0] == ["A", "A", "BELL", "BELL", "K"]
    assert body["window"][1] == ["SEVEN", "BELL", "A", "K", "Q"]
    assert body["total_win"] == 40


@pytest.mark.parametrize(
    ("stops", "count", "scatter_payout", "total"),
    [
        ([12, 13, 13, 1, 1], 3, 200, 290),  # 2x total bet + line wins
        ([12, 13, 13, 12, 1], 4, 1000, 1090),  # 10x total bet + line wins
        ([11, 12, 12, 11, 12], 5, 5000, 5020),  # 50x total bet + two 3 x A runs after the scatters
    ],
)
def test_scatter_pays_total_bet_from_anywhere(
    spin: Spin, stops: list[int], count: int, scatter_payout: int, total: int
) -> None:
    body = spin(stops)

    assert body["scatter"]["count"] == count
    assert body["scatter"]["payout"] == scatter_payout
    assert body["total_win"] == total


def test_two_scatters_pay_nothing(spin: Spin) -> None:
    body = spin([12, 13, 0, 0, 0])

    assert body["scatter"] == {"count": 2, "payout": 0, "positions": [[0, 0], [0, 1]]}


def test_payout_scales_with_bet(spin: Spin) -> None:
    body = spin([0, 8, 3, 7, 6], bet=20)

    assert body["line_bet"] == 1
    assert body["total_win"] == 520


def test_real_rng_returns_valid_stops(client: APIClient) -> None:
    response = client.post("/api/spin/", {"bet": 20}, format="json")

    assert response.status_code == 200
    body = response.json()
    assert len(body["stops"]) == 5
    assert all(0 <= stop < 15 for stop in body["stops"])
    assert len(body["window"]) == 3
    assert body["total_win"] == sum(w["payout"] for w in body["line_wins"]) + body["scatter"]["payout"]


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({}, "This field is required."),
        ({"bet": "abc"}, "A valid integer is required."),
        ({"bet": 0}, "Ensure this value is greater than or equal to 20."),
        ({"bet": 10020}, "Ensure this value is less than or equal to 10000."),
        ({"bet": 30}, "Bet must be a multiple of 20."),
    ],
)
def test_invalid_bet_is_rejected(client: APIClient, payload: dict, message: str) -> None:
    response = client.post("/api/spin/", payload, format="json")

    assert response.status_code == 400
    assert response.json() == {"bet": [message]}


def test_spin_rejects_get(client: APIClient) -> None:
    assert client.get("/api/spin/").status_code == 405
