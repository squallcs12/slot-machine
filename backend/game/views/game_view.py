from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game import config


class GameView(APIView):
    """Static game definition, so clients never hard-code it."""

    permission_classes = (AllowAny,)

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
                "spin_limit": {
                    "min_interval": config.MIN_SPIN_INTERVAL,
                    "per_minute": round(60 * config.MAX_SESSIONS_PER_PLAYER / config.MIN_SPIN_INTERVAL, 2),
                    "per_minute_per_ip": round(60 * config.MAX_PLAYERS_PER_IP / config.MIN_SPIN_INTERVAL, 2),
                },
            }
        )
