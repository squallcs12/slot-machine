from django.contrib import admin

from game.models import Spin


@admin.register(Spin)
class SpinAdmin(admin.ModelAdmin):
    """Read-only audit trail, e.g. to check a player's disputed spin."""

    list_display = ("__str__", "balance_after", "created_at")
    search_fields = ("user__username",)
    ordering = ("-id",)

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False
