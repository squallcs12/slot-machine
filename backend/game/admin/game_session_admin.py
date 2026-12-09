from django.contrib import admin

from game.models import GameSession


@admin.register(GameSession)
class GameSessionAdmin(admin.ModelAdmin):
    """Delete a session here to free a slot, e.g. for a player locked out by a forgotten login."""

    list_display = ("user", "created_at", "last_seen")
    search_fields = ("user__username",)
    ordering = ("-last_seen",)
