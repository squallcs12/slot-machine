from django.contrib.auth import authenticate
from django.db import transaction
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game import config, rng
from game.engine import evaluate
from game.models import Wallet
from game.serializers import LoginSerializer, SpinRequestSerializer
from game.sessions import SessionLimitError, open_session
from game.throttles import SpinIpRateThrottle, SpinRateThrottle


def player_payload(user) -> dict:
    return {"username": user.username, "balance": user.wallet.balance}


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
                    "per_minute_per_ip": round(
                        60
                        * config.MAX_PLAYERS_PER_IP
                        * config.MAX_SESSIONS_PER_PLAYER
                        / config.MIN_SPIN_INTERVAL,
                        2,
                    ),
                },
            }
        )


class LoginView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = authenticate(request, **serializer.validated_data)
        if user is None:
            return Response({"detail": "Invalid username or password."}, status=400)
        try:
            session = open_session(user)
        except SessionLimitError as limit:
            return Response({"detail": limit.message}, status=limit.status)
        return Response({"token": session.key, **player_payload(user)})


class LogoutView(APIView):
    def post(self, request: Request) -> Response:
        request.auth.delete()
        return Response(status=204)


class MeView(APIView):
    def get(self, request: Request) -> Response:
        return Response(player_payload(request.user))


class SpinView(APIView):
    """Debit the bet, produce one spin and credit its win. Amounts are integer minor units."""

    throttle_classes = (SpinRateThrottle, SpinIpRateThrottle)

    def check_throttles(self, request: Request) -> None:
        throttles = self.get_throttles()
        waits = [t.wait() for t in throttles if not t.allow_request(request, self)]
        if waits:
            self.throttled(request, max(waits))
        for throttle in throttles:
            throttle.commit()

    def post(self, request: Request) -> Response:
        serializer = SpinRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        bet = serializer.validated_data["bet"]

        with transaction.atomic():
            # Lock the wallet row so concurrent spins cannot overspend.
            wallet = Wallet.objects.select_for_update().get(user=request.user)
            if wallet.balance < bet:
                return Response({"bet": ["Insufficient balance."]}, status=400)
            result = evaluate(rng.random_stops(), bet)
            wallet.balance += result.total_win - bet
            wallet.save(update_fields=["balance"])

        return Response({**result.to_dict(), "balance": wallet.balance})
