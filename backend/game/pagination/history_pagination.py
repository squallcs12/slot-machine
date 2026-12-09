from rest_framework.pagination import PageNumberPagination

from game import config


class HistoryPagination(PageNumberPagination):
    """`?page=N`, `config.HISTORY_PAGE_SIZE` spins per page, newest first."""

    def get_page_size(self, request) -> int:
        return config.HISTORY_PAGE_SIZE
