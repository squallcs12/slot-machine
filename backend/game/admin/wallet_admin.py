from django.contrib import admin

from game.models import Wallet


@admin.register(Wallet)
class WalletAdmin(admin.ModelAdmin):
    """Top up a player by editing `balance` (minor units) in the list or on the page."""

    list_display = ("user", "balance")
    list_editable = ("balance",)
    search_fields = ("user__username",)
    ordering = ("user__username",)
