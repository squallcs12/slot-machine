from rest_framework.generics import ListAPIView

from game.models import Spin
from game.pagination.history_pagination import HistoryPagination
from game.serializers.spin_history_serializer import SpinHistorySerializer


class HistoryView(ListAPIView):
    """The logged-in player's own past spins, newest first."""

    serializer_class = SpinHistorySerializer
    pagination_class = HistoryPagination

    def get_queryset(self):
        return Spin.objects.filter(user=self.request.user)
