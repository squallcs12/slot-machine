from rest_framework.throttling import SimpleRateThrottle

from game import config


class LoginRateThrottle(SimpleRateThrottle):
    """`MAX_LOGIN_ATTEMPTS` login attempts per `LOGIN_ATTEMPT_WINDOW` seconds, per account.

    Keyed by the username in the request body, not the IP, so a guesser cannot get round it by
    changing address. Every attempt counts, successful or not and whether or not the account
    exists, so the throttle does not reveal which usernames are real. Requests without a
    username are not throttled; the serializer rejects them.
    """

    scope = "login"

    def get_cache_key(self, request, view) -> str | None:
        data = request.data
        username = str(data.get("username") or "").strip() if hasattr(data, "get") else ""
        if not username:
            return None
        return self.cache_format % {"scope": self.scope, "ident": username}

    def get_rate(self) -> str:
        return f"{config.MAX_LOGIN_ATTEMPTS}/{config.LOGIN_ATTEMPT_WINDOW}s"

    def parse_rate(self, rate: str) -> tuple[int, int]:
        return config.MAX_LOGIN_ATTEMPTS, config.LOGIN_ATTEMPT_WINDOW
