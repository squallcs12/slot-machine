"""Spin history: every played spin is stored and the player can list their own, newest first."""

from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from game import config
from tests.conftest import PASSWORD

ILLUSTRATION = [0, 0, 0, 0, 0]  # wins 10 on a bet of 100
NO_WIN = [11, 12, 3, 9, 1]


@pytest.fixture(autouse=True)
def _allow_several_spins(monkeypatch) -> None:
    """Let one player spin a few times without waiting out the spin throttle."""
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 5)


def history(client: APIClient, page: int = 1):
    return client.get("/api/history/", {"page": page})


def test_history_starts_empty(client: APIClient) -> None:
    response = history(client)

    assert response.status_code == 200
    assert response.json() == {"count": 0, "next": None, "previous": None, "results": []}


def test_a_spin_can_be_viewed_again_exactly_as_played(client: APIClient, spin) -> None:
    played = spin(ILLUSTRATION)

    body = history(client).json()

    assert body["count"] == 1
    entry = body["results"][0]
    assert entry["balance_after"] == played["balance"]
    assert entry["created_at"]
    # The stored result is the spin response without the wallet balance.
    assert entry["result"] == {key: value for key, value in played.items() if key != "balance"}
    assert entry["result"]["window"][0] == ["SEVEN", "BELL", "A", "K", "Q"]
    assert entry["result"]["line_wins"][0]["line"] == 5


def test_newest_spin_comes_first(client: APIClient, spin) -> None:
    first = spin(NO_WIN)
    second = spin(ILLUSTRATION)

    results = history(client).json()["results"]

    assert [r["result"]["stops"] for r in results] == [second["stops"], first["stops"]]
    assert results[0]["id"] > results[1]["id"]


def test_history_pages_follow_the_configured_size(client: APIClient, spin, monkeypatch) -> None:
    monkeypatch.setattr(config, "HISTORY_PAGE_SIZE", 2)
    for _ in range(3):
        spin(NO_WIN)

    first, second = history(client, 1).json(), history(client, 2).json()

    assert (first["count"], len(first["results"]), first["next"] is not None) == (3, 2, True)
    assert (len(second["results"]), second["next"]) == (1, None)
    assert history(client, 3).status_code == 404


def test_players_only_see_their_own_history(client: APIClient, spin, make_player, anonymous) -> None:
    spin(ILLUSTRATION)
    make_player("bob")
    token = anonymous.post(
        "/api/auth/login/", {"username": "bob", "password": PASSWORD}, format="json"
    ).json()["token"]
    bob = APIClient()
    bob.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    assert history(bob).json()["count"] == 0
    assert history(client).json()["count"] == 1


def test_history_requires_login(anonymous: APIClient) -> None:
    assert history(anonymous).status_code == 401


def test_refused_spins_are_not_recorded(make_player, anonymous: APIClient, client: APIClient) -> None:
    make_player("poor", balance=50)
    token = anonymous.post(
        "/api/auth/login/", {"username": "poor", "password": PASSWORD}, format="json"
    ).json()["token"]
    poor = APIClient()
    poor.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    assert poor.post("/api/spin/", {"bet": 100}, format="json").status_code == 400  # too poor
    assert poor.post("/api/spin/", {"bet": 30}, format="json").status_code == 400  # invalid bet

    assert history(poor).json()["count"] == 0


def test_throttled_spins_are_not_recorded(client: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 1)
    with patch("game.rng.random_stops", return_value=NO_WIN):
        assert client.post("/api/spin/", {"bet": 100}, format="json").status_code == 200
        assert client.post("/api/spin/", {"bet": 100}, format="json").status_code == 429

    assert history(client).json()["count"] == 1


def test_staff_can_audit_spins_read_only_in_the_admin(client: APIClient, spin) -> None:
    spin(ILLUSTRATION)
    staff = get_user_model().objects.create_superuser("root", password="root-pass")
    admin = APIClient()
    admin.force_login(staff)

    page = admin.get("/admin/game/spin/").content.decode()

    assert "alice spin" in page
    assert "/admin/game/spin/add/" not in page  # spins are never created by hand
