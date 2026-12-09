from django.conf import settings
from django.db import models
from django.db.models.signals import post_save
from django.dispatch import receiver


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
