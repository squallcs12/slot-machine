"""Wallet rules: spins debit the bet and credit the win; staff top up in the admin."""

from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from game.models import Wallet
from tests.conftest import STARTING_BALANCE

ILLUSTRATION = [0, 0, 0, 0, 0]  # 3 x A on line 5: wins 10 on a 100 bet
NO_WIN = [11, 12, 3, 9, 1]  # pays nothing, scatters included


def balance(client: APIClient) -> int:
    return client.get("/api/me/").json()["balance"]


def test_winning_spin_debits_bet_and_credits_win(client: APIClient, spin) -> None:
    body = spin(ILLUSTRATION)

    assert body["total_win"] == 10
    assert body["balance"] == STARTING_BALANCE - 100 + 10
    assert balance(client) == STARTING_BALANCE - 90


def test_losing_spin_only_debits_the_bet(client: APIClient, spin) -> None:
    body = spin(NO_WIN)

    assert body["total_win"] == 0
    assert body["balance"] == STARTING_BALANCE - 100


def test_insufficient_balance_rejects_the_spin(make_player, anonymous: APIClient) -> None:
    make_player("bob", balance=80)
    token = anonymous.post(
        "/api/auth/login/", {"username": "bob", "password": "s3cret-pass"}, format="json"
    ).json()["token"]
    bob = APIClient()
    bob.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    with patch("game.rng.random_stops") as random_stops:
        response = bob.post("/api/spin/", {"bet": 100}, format="json")

    assert response.status_code == 400
    assert response.json() == {"bet": ["Insufficient balance."]}
    random_stops.assert_not_called()
    assert balance(bob) == 80


def test_a_bet_equal_to_the_balance_is_allowed(make_player, anonymous: APIClient) -> None:
    make_player("bob", balance=100)
    token = anonymous.post(
        "/api/auth/login/", {"username": "bob", "password": "s3cret-pass"}, format="json"
    ).json()["token"]
    bob = APIClient()
    bob.credentials(HTTP_AUTHORIZATION=f"Token {token}")

    with patch("game.rng.random_stops", return_value=NO_WIN):
        response = bob.post("/api/spin/", {"bet": 100}, format="json")

    assert response.status_code == 200
    assert response.json()["balance"] == 0


def test_spin_requires_login(anonymous: APIClient) -> None:
    assert anonymous.post("/api/spin/", {"bet": 100}, format="json").status_code == 401


def test_game_definition_is_public(anonymous: APIClient) -> None:
    assert anonymous.get("/api/game/").status_code == 200


@pytest.fixture
def staff_client() -> APIClient:
    staff = get_user_model().objects.create_superuser("root", password="root-pass")
    staff_client = APIClient()
    staff_client.force_login(staff)
    return staff_client


def test_admin_lists_wallets_with_balances(staff_client: APIClient, make_player) -> None:
    make_player("carol", balance=4200)

    response = staff_client.get("/admin/game/wallet/")

    assert response.status_code == 200
    page = response.content.decode()
    assert "carol" in page
    assert "4200" in page


def test_admin_topup_is_visible_to_the_player(staff_client: APIClient, client: APIClient) -> None:
    wallet = Wallet.objects.get(user__username="alice")

    response = staff_client.post(
        f"/admin/game/wallet/{wallet.pk}/change/", {"user": wallet.user_id, "balance": 5000}
    )

    assert response.status_code == 302
    assert balance(client) == 5000


def test_admin_requires_staff(client: APIClient, anonymous: APIClient) -> None:
    assert anonymous.get("/admin/game/wallet/").status_code == 302  # redirected to login
