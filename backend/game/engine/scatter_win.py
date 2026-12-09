from dataclasses import dataclass

from game.engine.position import Position


@dataclass(frozen=True)
class ScatterWin:
    count: int
    payout: int
    positions: list[Position]
