from collections.abc import Callable
from unittest.mock import patch

import pytest
from rest_framework.test import APIClient


@pytest.fixture
def client() -> APIClient:
    return APIClient()


@pytest.fixture
def spin(client: APIClient) -> Callable[..., dict]:
    """POST /api/spin/ with the reels forced to stop at `stops`."""

    def _spin(stops: list[int], bet: int = 100) -> dict:
        with patch("game.rng.random_stops", return_value=stops):
            response = client.post("/api/spin/", {"bet": bet}, format="json")
        assert response.status_code == 200, response.content
        return response.json()

    return _spin
