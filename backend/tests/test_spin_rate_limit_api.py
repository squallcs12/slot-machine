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


def spin(client: APIClient, bet: int = 100, **headers):
    return client.post("/api/spin/", {"bet": bet}, format="json", **headers)


def player_client(anonymous: APIClient, username: str) -> APIClient:
    token = anonymous.post(
        "/api/auth/login/", {"username": username, "password": PASSWORD}, format="json"
    ).json()["token"]
    authed = APIClient()
    authed.credentials(HTTP_AUTHORIZATION=f"Token {token}")
    return authed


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
    bob = player_client(anonymous, "bob")
    spin(client)

    assert spin(bob).status_code == 200


def test_players_on_one_ip_share_a_limit(client: APIClient, make_player, anonymous: APIClient, monkeypatch):
    monkeypatch.setattr(config, "MAX_PLAYERS_PER_IP", 2)
    make_player("bob")
    make_player("carol")
    bob, carol = player_client(anonymous, "bob"), player_client(anonymous, "carol")

    assert spin(client).status_code == 200
    assert spin(bob).status_code == 200
    assert spin(carol).status_code == 429  # a third player on the same IP
    # The refusal above must not have spent carol's own allowance.
    assert spin(carol, REMOTE_ADDR="10.9.9.9").status_code == 200
    with after(config.MIN_SPIN_INTERVAL):
        assert spin(carol).status_code == 200


def test_ip_limit_is_calculated_from_players_and_sessions(client: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_PLAYERS_PER_IP", 3)
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 2)
    # The IP allows 3 * 2 = 6 spins per interval, but one player only 2.
    assert [spin(client).status_code for _ in range(3)] == [200, 200, 429]


def test_forwarded_header_is_ignored_by_default(client, make_player, anonymous, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_PLAYERS_PER_IP", 1)
    make_player("bob")
    bob = player_client(anonymous, "bob")

    assert spin(client, HTTP_X_FORWARDED_FOR="1.1.1.1").status_code == 200
    # A spoofed header must not give bob a fresh IP.
    assert spin(bob, HTTP_X_FORWARDED_FOR="2.2.2.2").status_code == 429


def test_trusted_proxy_hop_identifies_the_ip(client, make_player, anonymous, monkeypatch, settings) -> None:
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, "NUM_PROXIES": 1}
    monkeypatch.setattr(config, "MAX_PLAYERS_PER_IP", 1)
    make_player("bob")
    bob = player_client(anonymous, "bob")

    assert spin(client, HTTP_X_FORWARDED_FOR="1.1.1.1, 9.9.9.9").status_code == 200
    # Only the entry our proxy appended (the last) counts: bob shares it, so he is limited.
    assert spin(bob, HTTP_X_FORWARDED_FOR="2.2.2.2, 9.9.9.9").status_code == 429
    assert spin(bob, HTTP_X_FORWARDED_FOR="2.2.2.2, 8.8.8.8").status_code == 200


def test_rate_scales_with_the_sessions_a_player_may_hold(client: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 2)

    statuses = [spin(client).status_code for _ in range(3)]

    assert statuses == [200, 200, 429]
    with after(config.MIN_SPIN_INTERVAL):
        assert spin(client).status_code == 200


def test_unauthenticated_spin_is_401_not_throttled(anonymous: APIClient) -> None:
    assert spin(anonymous).status_code == 401
    assert spin(anonymous).status_code == 401


def test_game_definition_publishes_the_derived_rates(anonymous: APIClient, monkeypatch) -> None:
    def spin_limit() -> dict:
        return anonymous.get("/api/game/").json()["spin_limit"]

    assert spin_limit() == {"min_interval": 1.0, "per_minute": 60.0, "per_minute_per_ip": 600.0}

    monkeypatch.setattr(config, "MIN_SPIN_INTERVAL", 2.5)
    assert spin_limit() == {"min_interval": 2.5, "per_minute": 24.0, "per_minute_per_ip": 240.0}

    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 3)
    monkeypatch.setattr(config, "MAX_PLAYERS_PER_IP", 4)
    assert spin_limit() == {"min_interval": 2.5, "per_minute": 72.0, "per_minute_per_ip": 288.0}
