from datetime import timedelta

from django.db import connection, transaction
from django.utils import timezone

from game import config
from game.models import GameSession

# Arbitrary constant: serialises logins so two at once cannot both slip under a limit.
LOGIN_LOCK = 7_351_001


class SessionLimitError(Exception):
    def __init__(self, message: str, status: int) -> None:
        super().__init__(message)
        self.message = message
        self.status = status


def idle_cutoff():
    return timezone.now() - timedelta(seconds=config.SESSION_IDLE_TIMEOUT)


def open_session(user) -> GameSession:
    """Start a session, or raise SessionLimitError if a configured limit is reached."""
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", [LOGIN_LOCK])
        GameSession.objects.filter(last_seen__lt=idle_cutoff()).delete()

        if GameSession.objects.filter(user=user).count() >= config.MAX_SESSIONS_PER_PLAYER:
            raise SessionLimitError("You are already logged in on another device.", 409)
        if GameSession.objects.count() >= config.MAX_ACTIVE_SESSIONS:
            raise SessionLimitError("The game is full. Please try again later.", 503)
        return GameSession.objects.create(user=user)
