"""Login throttle: limited attempts per account, through the HTTP API."""

from rest_framework.test import APIClient

from game import config
from tests.conftest import PASSWORD
from tests.helpers import after


def login(client: APIClient, username: str = "alice", password: str = PASSWORD, **extra):
    return client.post(
        "/api/auth/login/", {"username": username, "password": password}, format="json", **extra
    )


def test_attempts_past_the_limit_are_refused_even_with_the_right_password(make_player, anonymous) -> None:
    make_player()

    wrong = [login(anonymous, password="nope").status_code for _ in range(config.MAX_LOGIN_ATTEMPTS)]
    refused = login(anonymous)

    assert wrong == [400] * config.MAX_LOGIN_ATTEMPTS
    assert refused.status_code == 429
    assert refused.json()["detail"].startswith("Request was throttled.")
    assert int(refused["Retry-After"]) > 0


def test_the_lock_is_per_account(make_player, anonymous) -> None:
    make_player("alice")
    make_player("bob")
    for _ in range(config.MAX_LOGIN_ATTEMPTS):
        login(anonymous, "alice", password="nope")

    assert login(anonymous, "alice").status_code == 429
    assert login(anonymous, "bob").status_code == 200


def test_changing_ip_does_not_get_round_it(make_player, anonymous) -> None:
    make_player()
    for _ in range(config.MAX_LOGIN_ATTEMPTS):
        login(anonymous, password="nope", REMOTE_ADDR="10.0.0.1")

    assert login(anonymous, REMOTE_ADDR="10.9.9.9").status_code == 429


def test_unknown_accounts_are_throttled_too(anonymous) -> None:
    """So the throttle cannot be used to tell real usernames from made-up ones."""
    for _ in range(config.MAX_LOGIN_ATTEMPTS):
        assert login(anonymous, "ghost").status_code == 400

    assert login(anonymous, "ghost").status_code == 429


def test_the_account_unlocks_after_the_window(make_player, anonymous) -> None:
    make_player()
    for _ in range(config.MAX_LOGIN_ATTEMPTS):
        login(anonymous, password="nope")
    assert login(anonymous).status_code == 429

    with after(config.LOGIN_ATTEMPT_WINDOW):
        assert login(anonymous).status_code == 200


def test_the_limit_is_configurable(make_player, anonymous, monkeypatch) -> None:
    monkeypatch.setattr(config, "MAX_LOGIN_ATTEMPTS", 2)
    make_player()

    assert [login(anonymous, password="nope").status_code for _ in range(3)] == [400, 400, 429]


def test_ordinary_logins_stay_within_the_limit(make_player, anonymous) -> None:
    make_player()

    for _ in range(config.MAX_LOGIN_ATTEMPTS):
        token = login(anonymous).json()["token"]
        anonymous.post("/api/auth/logout/", headers={"Authorization": f"Token {token}"})

    assert login(anonymous).status_code == 429  # every attempt counts, not only failures


def test_requests_without_a_username_are_rejected_not_throttled(anonymous) -> None:
    for _ in range(config.MAX_LOGIN_ATTEMPTS + 2):
        response = anonymous.post("/api/auth/login/", {"password": "x"}, format="json")
        assert response.status_code == 400


def test_odd_request_bodies_get_a_400_not_a_crash(anonymous) -> None:
    assert anonymous.post("/api/auth/login/", ["alice"], format="json").status_code == 400
    assert (
        anonymous.post("/api/auth/login/", {"username": "  ", "password": "x"}, format="json").status_code
        == 400
    )
