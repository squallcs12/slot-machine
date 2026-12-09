from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game import config, rng
from game.engine import evaluate
from game.serializers import SpinRequestSerializer


class GameView(APIView):
    """Static game definition, so clients never hard-code it."""

    def get(self, request: Request) -> Response:
        return Response(
            {
                "name": "Sunrise Sevens",
                "reels": config.REELS,
                "rows": config.ROWS,
                "symbols": config.SYMBOLS,
                "paytable": config.PAYTABLE,
                "scatter_pays": config.SCATTER_PAYS,
                "paylines": config.PAYLINES,
                "bet": {
                    "min": config.MIN_BET,
                    "max": config.MAX_BET,
                    "step": config.BET_STEP,
                },
            }
        )


class SpinView(APIView):
    """Produce one spin and its win. Amounts are integer minor units."""

    def post(self, request: Request) -> Response:
        serializer = SpinRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = evaluate(rng.random_stops(), serializer.validated_data["bet"])
        return Response(result.to_dict())
