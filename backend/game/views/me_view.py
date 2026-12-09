from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game.views.player_payload import player_payload


class MeView(APIView):
    def get(self, request: Request) -> Response:
        return Response(player_payload(request.user))
