from django.conf import settings
from django.db import models


class Spin(models.Model):
    """One played spin, kept so the player can look at it again."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="spins")
    result = models.JSONField(help_text="The spin result exactly as the player saw it.")
    balance_after = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-id",)
        indexes = (models.Index(fields=["user", "-id"]),)

    def __str__(self) -> str:
        return f"{self.user} spin {self.pk}"
