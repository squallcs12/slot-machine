from rest_framework.throttling import SimpleRateThrottle, UserRateThrottle

from game import config


class CheckThenRecord:
    """Check without recording; the view calls `commit()` once every throttle has passed.

    DRF records a request as soon as one throttle passes, so a spin refused by a
    second throttle would still spend the first one's allowance.
    """

    def throttle_success(self) -> bool:
        return True

    def commit(self) -> None:
        self.history.insert(0, self.now)
        self.cache.set(self.key, self.history, self.duration)


class SpinRateThrottle(CheckThenRecord, UserRateThrottle):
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


class SpinIpRateThrottle(CheckThenRecord, SimpleRateThrottle):
    """The per-player spin rate, times the people who may share one IP.

    `MAX_PLAYERS_PER_IP * MAX_SESSIONS_PER_PLAYER` spins per `MIN_SPIN_INTERVAL`,
    keyed by client IP. Which header supplies the IP is decided by the
    NUM_PROXIES setting (see README); by default only REMOTE_ADDR is trusted.
    """

    scope = "spin_ip"

    def get_cache_key(self, request, view) -> str:
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}

    def get_rate(self) -> str:
        return f"{self._limit()}/{config.MIN_SPIN_INTERVAL}s"

    def parse_rate(self, rate: str) -> tuple[int, float]:
        return self._limit(), config.MIN_SPIN_INTERVAL

    @staticmethod
    def _limit() -> int:
        return config.MAX_PLAYERS_PER_IP * config.MAX_SESSIONS_PER_PLAYER
