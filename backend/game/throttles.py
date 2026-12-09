from rest_framework.throttling import SimpleRateThrottle, UserRateThrottle

from game import config


class SpinRateThrottle(UserRateThrottle):
    """Each session may spin once per `config.MIN_SPIN_INTERVAL` seconds.

    The limit is kept per player, and a player may hold `MAX_SESSIONS_PER_PLAYER`
    sessions at once, so the player's rate is calculated as
    `MAX_SESSIONS_PER_PLAYER` spins per interval, i.e.
    `60 * MAX_SESSIONS_PER_PLAYER / MIN_SPIN_INTERVAL` per minute.
    Calculating it (rather than a fixed "N/min" string) avoids a minute-long burst.
    Both settings are read per request. Rejected requests are not recorded and do
    not extend the wait.
    """

    scope = "spin"

    def get_rate(self) -> str:
        return f"{config.MAX_SESSIONS_PER_PLAYER}/{config.MIN_SPIN_INTERVAL}s"

    def parse_rate(self, rate: str) -> tuple[int, float]:
        return config.MAX_SESSIONS_PER_PLAYER, config.MIN_SPIN_INTERVAL


class SpinIpRateThrottle(SimpleRateThrottle):
    """`MAX_PLAYERS_PER_IP` spins per `MIN_SPIN_INTERVAL`, keyed by client IP.

    People sharing an IP are assumed to be playing together with one session
    each, so, unlike the per-player limit, this is not multiplied by
    `MAX_SESSIONS_PER_PLAYER`. Which header supplies the IP is decided by the
    NUM_PROXIES setting (see README); by default only REMOTE_ADDR is trusted.
    """

    scope = "spin_ip"

    def get_cache_key(self, request, view) -> str:
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}

    def get_rate(self) -> str:
        return f"{config.MAX_PLAYERS_PER_IP}/{config.MIN_SPIN_INTERVAL}s"

    def parse_rate(self, rate: str) -> tuple[int, float]:
        return config.MAX_PLAYERS_PER_IP, config.MIN_SPIN_INTERVAL
