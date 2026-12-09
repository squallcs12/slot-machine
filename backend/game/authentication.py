from django.utils import timezone
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed

from game.models import GameSession
from game.sessions import idle_cutoff


class SessionAuthentication(TokenAuthentication):
    """`Authorization: Token <key>` against GameSession, with an idle timeout."""

    model = GameSession

    def authenticate_credentials(self, key: str):
        try:
            session = GameSession.objects.select_related("user").get(key=key)
        except GameSession.DoesNotExist:
            raise AuthenticationFailed("Invalid token.") from None
        if not session.user.is_active:
            raise AuthenticationFailed("User inactive or deleted.")
        if session.last_seen < idle_cutoff():
            session.delete()
            raise AuthenticationFailed("Session expired.")
        session.last_seen = timezone.now()
        session.save(update_fields=["last_seen"])
        return session.user, session
