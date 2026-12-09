"""Static definition of the Sunrise Sevens game.

Everything the product spec gave us lives here, plus the assumptions we had
to make where it was silent (marked ASSUMPTION). Changing the game means
changing this file only.
"""

import os

SEVEN = "SEVEN"
BELL = "BELL"
CHERRY = "CHERRY"
A = "A"
K = "K"
Q = "Q"
J = "J"
WILD = "WILD"
SCATTER = "SCATTER"

SYMBOLS = (SEVEN, BELL, CHERRY, A, K, Q, J, WILD, SCATTER)

REELS = 5
ROWS = 3

# Multiplier of the LINE bet, keyed by number of consecutive matches, counted left to right from any reel.
# Ordered from most to least valuable.
PAYTABLE: dict[str, dict[int, int]] = {
    SEVEN: {3: 10, 4: 50, 5: 500},
    BELL: {3: 5, 4: 20, 5: 100},
    CHERRY: {3: 4, 4: 15, 5: 75},
    A: {3: 2, 4: 8, 5: 30},
    K: {3: 1, 4: 5, 5: 20},
    Q: {3: 1, 4: 5, 5: 20},
    J: {3: 1, 4: 5, 5: 20},
}

# Multiplier of the TOTAL bet, keyed by number of SCATTERs anywhere in the window.
SCATTER_PAYS: dict[int, int] = {3: 2, 4: 10, 5: 50}

REEL_STRIPS: tuple[tuple[str, ...], ...] = (
    (SEVEN, BELL, A, K, CHERRY, Q, J, WILD, K, A, BELL, J, SCATTER, Q, A),
    (BELL, A, CHERRY, J, K, Q, WILD, A, SEVEN, K, J, BELL, Q, SCATTER, A),
    (A, K, Q, SEVEN, J, BELL, CHERRY, A, WILD, Q, K, J, A, SCATTER, BELL),
    (K, J, A, BELL, Q, CHERRY, A, SEVEN, WILD, J, Q, K, SCATTER, A, BELL),
    (Q, A, J, K, BELL, A, SEVEN, CHERRY, Q, WILD, J, A, BELL, SCATTER, K),
)

# The spec says "20 paylines" but does not define them. This common industry 20-line layout
# was confirmed by product. Each entry is the row index (0 = top) on reels 1..5.
PAYLINES: tuple[tuple[int, ...], ...] = (
    (1, 1, 1, 1, 1),
    (0, 0, 0, 0, 0),
    (2, 2, 2, 2, 2),
    (0, 1, 2, 1, 0),
    (2, 1, 0, 1, 2),
    (0, 0, 1, 2, 2),
    (2, 2, 1, 0, 0),
    (1, 0, 0, 0, 1),
    (1, 2, 2, 2, 1),
    (1, 0, 1, 2, 1),
    (1, 2, 1, 0, 1),
    (0, 1, 1, 1, 0),
    (2, 1, 1, 1, 2),
    (0, 1, 0, 1, 0),
    (2, 1, 2, 1, 2),
    (1, 1, 0, 1, 1),
    (1, 1, 2, 1, 1),
    (0, 0, 2, 0, 0),
    (2, 2, 0, 2, 2),
    (0, 2, 0, 2, 0),
)

# ASSUMPTION: money is handled in integer minor units (e.g. cents) to avoid
# floating point. Total bet must split evenly across all paylines.
BET_STEP = len(PAYLINES)
MIN_BET = BET_STEP  # 0.20
MAX_BET = 10_000  # 100.00

# ASSUMPTION: the spec does not mention concurrency, so these limits are ours.
# Each can be overridden with an environment variable of the same name.
# A session is active until the player logs out or is idle for SESSION_IDLE_TIMEOUT.
# At a limit, a new login is refused (never an older session logged out).
MAX_SESSIONS_PER_PLAYER = int(os.environ.get("MAX_SESSIONS_PER_PLAYER", "1"))
MAX_ACTIVE_SESSIONS = int(os.environ.get("MAX_ACTIVE_SESSIONS", "100"))
SESSION_IDLE_TIMEOUT = int(os.environ.get("SESSION_IDLE_TIMEOUT", "1800"))  # seconds

# ASSUMPTION: minimum time between two spins in one session, in seconds
# (env MIN_SPIN_INTERVAL). The spin API's per-player rate limit is derived from
# it and MAX_SESSIONS_PER_PLAYER: at most
# 60 * MAX_SESSIONS_PER_PLAYER / MIN_SPIN_INTERVAL spins per minute. Must be > 0.
MIN_SPIN_INTERVAL = float(os.environ.get("MIN_SPIN_INTERVAL", "1.0"))

# ASSUMPTION: at most this many people play together from one IP (env MAX_PLAYERS_PER_IP),
# e.g. an event on one wifi, each with a single session. The spin API's per-IP rate limit
# is derived from it: MAX_PLAYERS_PER_IP spins per MIN_SPIN_INTERVAL (one per player),
# not multiplied by MAX_SESSIONS_PER_PLAYER.
MAX_PLAYERS_PER_IP = int(os.environ.get("MAX_PLAYERS_PER_IP", "10"))


# ASSUMPTION: every played spin is stored forever (no retention policy) and the history
# API returns this many per page (env HISTORY_PAGE_SIZE).
HISTORY_PAGE_SIZE = int(os.environ.get("HISTORY_PAGE_SIZE", "20"))

# ASSUMPTION: login attempts are limited per account (the username submitted), so passwords
# cannot be guessed at full speed: at most MAX_LOGIN_ATTEMPTS per LOGIN_ATTEMPT_WINDOW seconds
# (env vars of the same names). Every attempt counts, including for unknown usernames.
MAX_LOGIN_ATTEMPTS = int(os.environ.get("MAX_LOGIN_ATTEMPTS", "5"))
LOGIN_ATTEMPT_WINDOW = int(os.environ.get("LOGIN_ATTEMPT_WINDOW", "300"))
