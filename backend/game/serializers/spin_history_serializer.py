from rest_framework import serializers

from game.models import Spin


class SpinHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Spin
        fields = ("id", "created_at", "balance_after", "result")
