from dataclasses import dataclass

from game.engine.position import Position


@dataclass(frozen=True)
class LineWin:
    line: int  # 1-based payline number
    symbol: str
    count: int
    payout: int
    positions: list[Position]
