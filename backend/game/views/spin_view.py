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

MAX_KEY_LENGTH = 64


class SpinView(APIView):
    """Debit the bet, produce one spin and credit its win. Amounts are integer minor units.

    Send an `Idempotency-Key` header (any unique string, e.g. a UUID, 1-64 characters) so a
    retry after a lost response cannot play twice: repeating a key returns the original
    response and changes nothing. Keys are per player.
    """

    throttle_classes = (SpinRateThrottle, SpinIpRateThrottle)

    def post(self, request: Request) -> Response:
        serializer = SpinRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        bet = serializer.validated_data["bet"]

        key = request.headers.get("Idempotency-Key")
        if key is not None and not 1 <= len(key) <= MAX_KEY_LENGTH:
            return Response(
                {"detail": f"Idempotency-Key must be 1 to {MAX_KEY_LENGTH} characters."}, status=400
            )

        with transaction.atomic():
            # Lock the wallet row so concurrent spins cannot overspend, and so two requests
            # with the same key run one after the other: the second then finds the first.
            wallet = Wallet.objects.select_for_update().get(user=request.user)
            if key is not None:
                earlier = Spin.objects.filter(user=request.user, idempotency_key=key).first()
                if earlier is not None:
                    if earlier.result["bet"] != bet:
                        return Response(
                            {"detail": "This Idempotency-Key was already used with a different bet."},
                            status=409,
                        )
                    return Response(
                        {**earlier.result, "balance": earlier.balance_after},
                        headers={"Idempotent-Replayed": "true"},
                    )
            if wallet.balance < bet:
                return Response({"bet": ["Insufficient balance."]}, status=400)
            result = evaluate(rng.random_stops(), bet)
            wallet.balance += result.total_win - bet
            wallet.save(update_fields=["balance"])
            Spin.objects.create(
                user=request.user,
                result=result.to_dict(),
                balance_after=wallet.balance,
                idempotency_key=key or "",
            )

        return Response({**result.to_dict(), "balance": wallet.balance})
