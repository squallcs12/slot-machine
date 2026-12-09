"""Spin throttle: one spin per MIN_SPIN_INTERVAL per player, through the HTTP API.

DRF's throttle timestamps come from SimpleRateThrottle.timer, which tests replace to move time.
"""

import time
from collections.abc import Iterator
from contextlib import contextmanager
from unittest.mock import patch

from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

from game import config
from tests.conftest import PASSWORD


@contextmanager
def after(seconds: float) -> Iterator[None]:
    moved = time.time() + seconds
    with patch.object(SimpleRateThrottle, "timer", staticmethod(lambda: moved)):
        yield


def spin(client: APIClient, bet: int = 100):
    return client.post("/api/spin/", {"bet": bet}, format="json")


def test_second_spin_inside_the_interval_is_throttled(client: APIClient) -> None:
    assert spin(client).status_code == 200

    response = spin(client)

    assert response.status_code == 429
    assert response.json()["detail"].startswith("Request was throttled.")
    assert response["Retry-After"] == "1"


def test_a_throttled_spin_changes_nothing(client: APIClient) -> None:
    first = spin(client).json()

    spin(client)

    assert client.get("/api/me/").json()["balance"] == first["balance"]


def test_spin_is_allowed_once_the_interval_has_passed(client: APIClient) -> None:
    spin(client)

    with after(config.MIN_SPIN_INTERVAL):
        assert spin(client).status_code == 200


def test_throttled_spins_do_not_extend_the_wait(client: APIClient) -> None:
    spin(client)

    with after(config.MIN_SPIN_INTERVAL / 2):
        assert spin(client).status_code == 429
    with after(config.MIN_SPIN_INTERVAL):
        assert spin(client).status_code == 200


def test_interval_is_configurable(client: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MIN_SPIN_INTERVAL", 5.0)
    spin(client)

    with after(4):
        throttled = spin(client)
    with after(5):
        accepted = spin(client)

    assert throttled.status_code == 429
    assert throttled["Retry-After"] == "1"  # about 1s of the 5s left
    assert accepted.status_code == 200


def test_players_are_throttled_separately(client: APIClient, make_player, anonymous: APIClient) -> None:
    make_player("bob")
    token = anonymous.post(
        "/api/auth/login/", {"username": "bob", "password": PASSWORD}, format="json"
    ).json()["token"]
    bob = APIClient()
    bob.credentials(HTTP_AUTHORIZATION=f"Token {token}")
    spin(client)

    assert spin(bob).status_code == 200


def test_rate_scales_with_the_sessions_a_player_may_hold(client: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 2)

    statuses = [spin(client).status_code for _ in range(3)]

    assert statuses == [200, 200, 429]
    with after(config.MIN_SPIN_INTERVAL):
        assert spin(client).status_code == 200


def test_unauthenticated_spin_is_401_not_throttled(anonymous: APIClient) -> None:
    assert spin(anonymous).status_code == 401
    assert spin(anonymous).status_code == 401


def test_game_definition_publishes_the_derived_rate(anonymous: APIClient, monkeypatch) -> None:
    assert anonymous.get("/api/game/").json()["spin_limit"] == {"min_interval": 1.0, "per_minute": 60.0}

    monkeypatch.setattr(config, "MIN_SPIN_INTERVAL", 2.5)
    assert anonymous.get("/api/game/").json()["spin_limit"] == {"min_interval": 2.5, "per_minute": 24.0}

    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 3)
    assert anonymous.get("/api/game/").json()["spin_limit"] == {"min_interval": 2.5, "per_minute": 72.0}
