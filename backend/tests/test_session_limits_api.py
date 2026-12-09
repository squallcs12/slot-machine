"""Concurrent-session limits and the idle timeout, driven through the HTTP API.

Limits are read from game.config at call time, so tests change them with
monkeypatch. Time is moved by patching django.utils.timezone.now.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from game import config
from game.models import GameSession
from tests.conftest import PASSWORD


def login(client: APIClient, username: str = "alice"):
    return client.post("/api/auth/login/", {"username": username, "password": PASSWORD}, format="json")


def me(client: APIClient, token: str):
    return client.get("/api/me/", headers={"Authorization": f"Token {token}"})


@contextmanager
def after(seconds: int) -> Iterator[None]:
    with patch("django.utils.timezone.now", return_value=timezone.now() + timedelta(seconds=seconds)):
        yield


def test_second_login_is_refused_and_the_first_keeps_working(make_player, anonymous: APIClient) -> None:
    make_player()
    first = login(anonymous).json()["token"]

    second = login(anonymous)

    assert second.status_code == 409
    assert second.json() == {"detail": "You are already logged in on another device."}
    assert me(anonymous, first).status_code == 200


def test_players_have_separate_limits(make_player, anonymous: APIClient) -> None:
    make_player("alice")
    make_player("bob")

    assert login(anonymous, "alice").status_code == 200
    assert login(anonymous, "bob").status_code == 200


def test_per_player_limit_is_configurable(make_player, anonymous: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_SESSIONS_PER_PLAYER", 2)
    make_player()

    first, second = login(anonymous), login(anonymous)
    third = login(anonymous)

    assert (first.status_code, second.status_code, third.status_code) == (200, 200, 409)
    assert first.json()["token"] != second.json()["token"]
    assert me(anonymous, first.json()["token"]).status_code == 200
    assert me(anonymous, second.json()["token"]).status_code == 200


def test_logging_out_frees_the_slot(make_player, anonymous: APIClient) -> None:
    make_player()
    token = login(anonymous).json()["token"]
    anonymous.post("/api/auth/logout/", headers={"Authorization": f"Token {token}"})

    assert login(anonymous).status_code == 200


def test_system_wide_limit_refuses_new_logins(make_player, anonymous: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_ACTIVE_SESSIONS", 1)
    make_player("alice")
    make_player("bob")
    token = login(anonymous, "alice").json()["token"]

    refused = login(anonymous, "bob")

    assert refused.status_code == 503
    assert refused.json() == {"detail": "The game is full. Please try again later."}
    anonymous.post("/api/auth/logout/", headers={"Authorization": f"Token {token}"})
    assert login(anonymous, "bob").status_code == 200


def test_idle_session_expires(make_player, anonymous: APIClient) -> None:
    make_player()
    token = login(anonymous).json()["token"]

    with after(config.SESSION_IDLE_TIMEOUT + 1):
        response = me(anonymous, token)

    assert response.status_code == 401
    assert response.json() == {"detail": "Session expired."}
    assert not GameSession.objects.exists()


def test_activity_keeps_a_session_alive(make_player, anonymous: APIClient) -> None:
    make_player()
    token = login(anonymous).json()["token"]
    step = config.SESSION_IDLE_TIMEOUT - 10

    with after(step):
        assert me(anonymous, token).status_code == 200
    with after(2 * step):  # past the timeout since login, but only `step` since last use
        assert me(anonymous, token).status_code == 200


def test_expired_sessions_stop_counting_towards_the_limit(make_player, anonymous: APIClient) -> None:
    make_player()
    login(anonymous)

    with after(config.SESSION_IDLE_TIMEOUT + 1):
        assert login(anonymous).status_code == 200


def test_idle_timeout_is_configurable(make_player, anonymous: APIClient, monkeypatch) -> None:
    monkeypatch.setattr(config, "SESSION_IDLE_TIMEOUT", 60)
    make_player()
    token = login(anonymous).json()["token"]

    with after(61):
        assert me(anonymous, token).status_code == 401


def test_deactivated_player_loses_access(make_player, anonymous: APIClient) -> None:
    user = make_player()
    token = login(anonymous).json()["token"]
    user.is_active = False
    user.save()

    assert me(anonymous, token).status_code == 401


def test_staff_can_delete_a_stuck_session_in_the_admin(make_player, anonymous: APIClient) -> None:
    make_player()
    login(anonymous)
    staff = get_user_model().objects.create_superuser("root", password="root-pass")
    admin = APIClient()
    admin.force_login(staff)
    assert "alice" in admin.get("/admin/game/gamesession/").content.decode()
    pk = GameSession.objects.get().pk

    admin.post(
        "/admin/game/gamesession/",
        {"action": "delete_selected", "_selected_action": [pk], "post": "yes"},
    )

    assert not GameSession.objects.exists()
    assert login(anonymous).status_code == 200
