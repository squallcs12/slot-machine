"""Random stop selection.

Uses the OS CSPRNG via `secrets`. A regulated deployment would swap this for a
certified RNG; it is isolated here so that swap touches one function.
"""

import secrets

from game.config import REEL_STRIPS


def random_stops() -> list[int]:
    return [secrets.randbelow(len(strip)) for strip in REEL_STRIPS]
