from django.db import transaction
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from game import rng
from game.engine.evaluate import evaluate
from game.models import Spin, Wallet
from game.serializers.spin_request_serializer import SpinRequestSerializer
from game.throttles.spin_ip_rate_throttle import SpinIpRateThrottle
from game.throttles.spin_rate_throttle import SpinRateThrottle


class SpinView(APIView):
    """Debit the bet, produce one spin and credit its win. Amounts are integer minor units."""

    throttle_classes = (SpinRateThrottle, SpinIpRateThrottle)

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
            Spin.objects.create(user=request.user, result=result.to_dict(), balance_after=wallet.balance)

        return Response({**result.to_dict(), "balance": wallet.balance})
