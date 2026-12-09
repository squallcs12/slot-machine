from rest_framework.throttling import UserRateThrottle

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
