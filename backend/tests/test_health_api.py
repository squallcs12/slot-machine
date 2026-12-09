"""Liveness and readiness probes, driven through the HTTP API."""

from unittest.mock import patch

from django.db import OperationalError
from rest_framework.test import APIClient


def test_liveness_needs_no_login(anonymous: APIClient) -> None:
    response = anonymous.get("/healthz/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_liveness_ignores_a_bad_token(anonymous: APIClient) -> None:
    assert anonymous.get("/healthz/", headers={"Authorization": "Token bogus"}).status_code == 200


def test_liveness_stays_up_when_dependencies_are_down(anonymous: APIClient) -> None:
    with patch("game.health.connection") as connection, patch("game.health.cache") as cache:
        connection.cursor.side_effect = OperationalError("db down")
        cache.set.side_effect = ConnectionError("redis down")

        assert anonymous.get("/healthz/").status_code == 200


def test_readiness_is_ok_when_dependencies_are_up(anonymous: APIClient) -> None:
    response = anonymous.get("/readyz/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": {"database": "ok", "cache": "ok"}}


def test_readiness_fails_when_the_database_is_down(anonymous: APIClient) -> None:
    with patch("game.health.connection") as connection:
        connection.cursor.side_effect = OperationalError("password=hunter2 host=10.0.0.5")

        response = anonymous.get("/readyz/")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "checks": {"database": "error", "cache": "ok"}}
    assert "hunter2" not in response.content.decode()  # no internals leaked


def test_readiness_fails_when_the_cache_is_down(anonymous: APIClient) -> None:
    with patch("game.health.cache") as cache:
        cache.set.side_effect = ConnectionError("redis down")

        response = anonymous.get("/readyz/")

    assert response.status_code == 503
    assert response.json()["checks"] == {"database": "ok", "cache": "error"}


def test_readiness_fails_when_the_cache_loses_what_it_was_given(anonymous: APIClient) -> None:
    with patch("game.health.cache") as cache:
        cache.get.return_value = None

        response = anonymous.get("/readyz/")

    assert response.status_code == 503
    assert response.json()["checks"]["cache"] == "error"


def test_probes_reject_post(anonymous: APIClient) -> None:
    assert anonymous.post("/healthz/").status_code == 405
    assert anonymous.post("/readyz/").status_code == 405
