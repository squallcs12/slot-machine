from dataclasses import asdict, dataclass

from game.engine.line_win import LineWin
from game.engine.scatter_win import ScatterWin


@dataclass(frozen=True)
class SpinResult:
    bet: int
    line_bet: int
    stops: list[int]
    window: list[list[str]]  # window[row][reel]
    line_wins: list[LineWin]
    scatter: ScatterWin
    total_win: int

    def to_dict(self) -> dict:
        return asdict(self)
