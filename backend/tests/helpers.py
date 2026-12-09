"""Shared test helpers."""

import time
from collections.abc import Iterator
from contextlib import contextmanager
from unittest.mock import patch

from rest_framework.throttling import SimpleRateThrottle


@contextmanager
def after(seconds: float) -> Iterator[None]:
    """Move DRF's throttle clock forward, without sleeping."""
    moved = time.time() + seconds
    with patch.object(SimpleRateThrottle, "timer", staticmethod(lambda: moved)):
        yield
