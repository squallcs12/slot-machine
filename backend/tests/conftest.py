from collections.abc import Callable
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.test import APIClient

from game.models import Wallet

PASSWORD = "s3cret-pass"
STARTING_BALANCE = 1_000_000


@pytest.fixture(autouse=True)
def _enable_db(db) -> None:
    """Every test talks to the database through the API."""


@pytest.fixture(autouse=True)
def _clear_throttle_history() -> None:
    """DRF keeps throttle history in the cache, which outlives each test's database."""
    cache.clear()


@pytest.fixture
def make_player() -> Callable[..., object]:
    """Create a player (as an admin would) and top the wallet up to `balance`."""

    def _make(username: str = "alice", balance: int = STARTING_BALANCE, **extra):
        user = get_user_model().objects.create_user(username, password=PASSWORD, **extra)
        Wallet.objects.filter(user=user).update(balance=balance)
        return user

    return _make


@pytest.fixture
def anonymous() -> APIClient:
    return APIClient()


@pytest.fixture
def client(make_player, anonymous: APIClient) -> APIClient:
    """A client logged in through POST /api/auth/login/ as a well-funded player."""
    make_player()
    response = anonymous.post("/api/auth/login/", {"username": "alice", "password": PASSWORD}, format="json")
    assert response.status_code == 200, response.content
    authed = APIClient()
    authed.credentials(HTTP_AUTHORIZATION=f"Token {response.json()['token']}")
    return authed


@pytest.fixture
def spin(client: APIClient) -> Callable[..., dict]:
    """POST /api/spin/ with the reels forced to stop at `stops`."""

    def _spin(stops: list[int], bet: int = 100) -> dict:
        with patch("game.rng.random_stops", return_value=stops):
            response = client.post("/api/spin/", {"bet": bet}, format="json")
        assert response.status_code == 200, response.content
        return response.json()

    return _spin
