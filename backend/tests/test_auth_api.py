"""Login, logout and identity, driven only through the HTTP API."""

from rest_framework.test import APIClient

from tests.conftest import PASSWORD


def login(client: APIClient, username: str = "alice", password: str = PASSWORD):
    return client.post("/api/auth/login/", {"username": username, "password": password}, format="json")


def test_login_returns_token_and_player(make_player, anonymous: APIClient) -> None:
    make_player(balance=2500)

    response = login(anonymous)

    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "alice"
    assert body["balance"] == 2500
    assert body["token"]


def test_new_player_starts_with_an_empty_wallet(make_player, anonymous: APIClient) -> None:
    make_player(balance=0)

    assert login(anonymous).json()["balance"] == 0


def test_token_authenticates_me(make_player, anonymous: APIClient) -> None:
    make_player(balance=700)
    token = login(anonymous).json()["token"]

    response = anonymous.get("/api/me/", headers={"Authorization": f"Token {token}"})

    assert response.status_code == 200
    assert response.json() == {"username": "alice", "balance": 700}


def test_login_twice_reuses_the_token(make_player, anonymous: APIClient) -> None:
    make_player()

    assert login(anonymous).json()["token"] == login(anonymous).json()["token"]


def test_wrong_password_is_rejected(make_player, anonymous: APIClient) -> None:
    make_player()

    response = login(anonymous, password="nope")

    assert response.status_code == 400
    assert response.json() == {"detail": "Invalid username or password."}


def test_unknown_user_is_rejected(anonymous: APIClient) -> None:
    assert login(anonymous, username="ghost").status_code == 400


def test_inactive_player_cannot_log_in(make_player, anonymous: APIClient) -> None:
    user = make_player()
    user.is_active = False
    user.save()

    assert login(anonymous).status_code == 400


def test_login_requires_both_fields(anonymous: APIClient) -> None:
    response = anonymous.post("/api/auth/login/", {}, format="json")

    assert response.status_code == 400
    assert response.json() == {
        "username": ["This field is required."],
        "password": ["This field is required."],
    }


def test_me_requires_a_valid_token(anonymous: APIClient) -> None:
    assert anonymous.get("/api/me/").status_code == 401
    assert anonymous.get("/api/me/", headers={"Authorization": "Token bogus"}).status_code == 401


def test_logout_invalidates_the_token(make_player, anonymous: APIClient) -> None:
    make_player()
    token = login(anonymous).json()["token"]
    headers = {"Authorization": f"Token {token}"}

    assert anonymous.post("/api/auth/logout/", headers=headers).status_code == 204
    assert anonymous.get("/api/me/", headers=headers).status_code == 401


def test_logout_requires_login(anonymous: APIClient) -> None:
    assert anonymous.post("/api/auth/logout/").status_code == 401
