from rest_framework import serializers

from game.config import BET_STEP, MAX_BET, MIN_BET


class SpinRequestSerializer(serializers.Serializer):
    bet = serializers.IntegerField(min_value=MIN_BET, max_value=MAX_BET)

    def validate_bet(self, value: int) -> int:
        if value % BET_STEP:
            raise serializers.ValidationError(f"Bet must be a multiple of {BET_STEP}.")
        return value


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField()
