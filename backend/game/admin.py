from django.contrib import admin

from game.models import GameSession, Wallet


@admin.register(Wallet)
class WalletAdmin(admin.ModelAdmin):
    """Top up a player by editing `balance` (minor units) in the list or on the page."""

    list_display = ("user", "balance")
    list_editable = ("balance",)
    search_fields = ("user__username",)
    ordering = ("user__username",)


@admin.register(GameSession)
class GameSessionAdmin(admin.ModelAdmin):
    """Delete a session here to free a slot, e.g. for a player locked out by a forgotten login."""

    list_display = ("user", "created_at", "last_seen")
    search_fields = ("user__username",)
    ordering = ("-last_seen",)
