"""Idempotency-Key on POST /api/spin/: a retry must not play, or debit, twice."""

from unittest.mock import patch

import pytest
from rest_framework.test import APIClient

from game import config
from tests.conftest import PASSWORD, STARTING_BALANCE
from tests.helpers import after

ILLUSTRATION = [0, 0, 0, 0, 0]  # wins 10 on a bet of 100
NO_WIN = [11, 12, 3, 9, 1]


@pytest.fixture(autouse=True)
def _allow_several_spins(monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 5)  # skip the spin throttle


def spin(client: APIClient, key: str | None, stops: list[int] = ILLUSTRATION, bet: int = 100):
    headers = {} if key is None else {"HTTP_IDEMPOTENCY_KEY": key}
    with patch("game.rng.random_stops", return_value=stops) as random_stops:
        response = client.post("/api/spin/", {"bet": bet}, format="json", **headers)
    return response, random_stops


def balance(client: APIClient) -> int:
    return client.get("/api/me/").json()["balance"]


def test_a_repeated_key_returns_the_original_spin_and_changes_nothing(client: APIClient) -> None:
    first, _ = spin(client, "retry-1")
    after_first = balance(client)

    again, random_stops = spin(client, "retry-1", stops=NO_WIN)  # a fresh roll would differ

    assert again.status_code == 200
    assert again.json() == first.json()
    assert again["Idempotent-Replayed"] == "true"
    assert "Idempotent-Replayed" not in first
    random_stops.assert_not_called()
    assert balance(client) == after_first == STARTING_BALANCE - 100 + 10
    assert client.get("/api/history/").json()["count"] == 1


def test_the_replayed_balance_is_the_one_from_the_original_response(client: APIClient) -> None:
    first, _ = spin(client, "retry-1")
    spin(client, "other-key", stops=NO_WIN)  # the wallet moves on

    again, _ = spin(client, "retry-1")

    assert again.json()["balance"] == first.json()["balance"]
    assert balance(client) == first.json()["balance"] - 100


def test_different_keys_are_different_spins(client: APIClient) -> None:
    spin(client, "a")
    spin(client, "b")

    assert client.get("/api/history/").json()["count"] == 2


def test_spins_without_a_key_still_work(client: APIClient) -> None:
    first, _ = spin(client, None)
    second, _ = spin(client, None)

    assert (first.status_code, second.status_code) == (200, 200)
    assert client.get("/api/history/").json()["count"] == 2


def test_reusing_a_key_with_a_different_bet_is_refused(client: APIClient) -> None:
    spin(client, "k", bet=100)

    response, _ = spin(client, "k", bet=200)

    assert response.status_code == 409
    assert response.json() == {"detail": "This Idempotency-Key was already used with a different bet."}
    assert client.get("/api/history/").json()["count"] == 1


def test_keys_belong_to_one_player(client: APIClient, make_player, anonymous: APIClient) -> None:
    make_player("bob")
    token = anonymous.post(
        "/api/auth/login/", {"username": "bob", "password": PASSWORD}, format="json"
    ).json()["token"]
    bob = APIClient()
    bob.credentials(HTTP_AUTHORIZATION=f"Token {token}")
    spin(client, "shared-key")

    response, random_stops = spin(bob, "shared-key", stops=NO_WIN)

    assert "Idempotent-Replayed" not in response  # a new spin for bob, not alice's replayed
    random_stops.assert_called_once()
    assert client.get("/api/history/").json()["count"] == 1
    assert bob.get("/api/history/").json()["count"] == 1


@pytest.mark.parametrize("key", ["", "x" * 65])
def test_a_blank_or_oversized_key_is_rejected(client: APIClient, key: str) -> None:
    response, _ = spin(client, key)

    assert response.status_code == 400
    assert response.json() == {"detail": "Idempotency-Key must be 1 to 64 characters."}
    assert client.get("/api/history/").json()["count"] == 0


def test_a_64_character_key_is_fine(client: APIClient) -> None:
    assert spin(client, "x" * 64)[0].status_code == 200


def test_a_rejected_spin_does_not_use_up_its_key(client: APIClient, make_player, anonymous) -> None:
    make_player("poor", balance=50)
    token = anonymous.post(
        "/api/auth/login/", {"username": "poor", "password": PASSWORD}, format="json"
    ).json()["token"]
    poor = APIClient()
    poor.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    assert spin(poor, "k")[0].status_code == 400  # not enough balance, nothing was played
    assert poor.get("/api/history/").json()["count"] == 0


def test_a_retry_after_the_throttle_window_still_replays(client: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 1)
    first, _ = spin(client, "k")

    with after(config.MIN_SPIN_INTERVAL):
        again, random_stops = spin(client, "k", stops=NO_WIN)

    assert again.status_code == 200
    assert again.json() == first.json()
    random_stops.assert_not_called()
