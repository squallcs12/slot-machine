from rest_framework.test import APIClient


def test_game_definition(client: APIClient) -> None:
    response = client.get("/api/game/")

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Sunrise Sevens"
    assert (body["reels"], body["rows"]) == (5, 3)
    assert len(body["paylines"]) == 20
    assert body["paytable"]["SEVEN"] == {"3": 10, "4": 50, "5": 500}
    assert body["scatter_pays"] == {"3": 2, "4": 10, "5": 50}
    assert body["bet"] == {"min": 20, "max": 10000, "step": 20}


def test_game_definition_rejects_post(client: APIClient) -> None:
    assert client.post("/api/game/", {}, format="json").status_code == 405
