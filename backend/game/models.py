import secrets

from django.conf import settings
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver


def generate_key() -> str:
    return secrets.token_hex(20)


class GameSession(models.Model):
    """One login. The key is the bearer token; `last_seen` drives the idle timeout."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="sessions")
    key = models.CharField(max_length=40, unique=True, default=generate_key, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.user} (last seen {self.last_seen:%Y-%m-%d %H:%M:%S})"


class Wallet(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="wallet")
    balance = models.PositiveBigIntegerField(
        default=0,
        help_text="Integer minor units (cents): 1000 = 10.00. Edit this to top up.",
    )

    def __str__(self) -> str:
        return f"{self.user}: {self.balance}"


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_wallet(sender, instance, created, **kwargs) -> None:
    if created:
        Wallet.objects.create(user=instance)
