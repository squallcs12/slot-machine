"""Pure spin evaluation: stops in, result out. No I/O, no randomness."""

from game.config import (
    PAYLINES,
    PAYTABLE,
    REEL_STRIPS,
    ROWS,
    SCATTER,
    SCATTER_PAYS,
    WILD,
)
from game.engine.line_win import LineWin
from game.engine.scatter_win import ScatterWin
from game.engine.spin_result import SpinResult


def build_window(stops: list[int]) -> list[list[str]]:
    """A stop is the strip index shown in the top row; strips wrap around."""
    columns = [
        [strip[(stop + row) % len(strip)] for row in range(ROWS)]
        for strip, stop in zip(REEL_STRIPS, stops, strict=True)
    ]
    return [[column[row] for column in columns] for row in range(ROWS)]


def best_line_match(symbols: list[str]) -> tuple[str, int, int] | None:
    """Return the highest-paying (symbol, start reel, count) run for a payline, if any.

    A run is consecutive matching symbols counted left to right; it may start on any reel.
    WILD substitutes for every paying symbol, so each paying symbol is tried from every
    starting reel and the most valuable interpretation wins (the leftmost on a tie). This also
    settles the case the spec is silent on: a line of only WILDs pays as the top symbol.
    """
    best: tuple[str, int, int] | None = None
    best_multiplier = 0
    for candidate, pays in PAYTABLE.items():
        for start in range(len(symbols)):
            count = 0
            for symbol in symbols[start:]:
                if symbol not in (candidate, WILD):
                    break
                count += 1
            multiplier = pays.get(count, 0)
            if multiplier > best_multiplier:
                best, best_multiplier = (candidate, start, count), multiplier
    return best


def evaluate(stops: list[int], bet: int) -> SpinResult:
    line_bet = bet // len(PAYLINES)
    window = build_window(stops)

    line_wins: list[LineWin] = []
    for index, rows in enumerate(PAYLINES, start=1):
        symbols = [window[row][reel] for reel, row in enumerate(rows)]
        match = best_line_match(symbols)
        if match is None:
            continue
        symbol, start, count = match
        line_wins.append(
            LineWin(
                line=index,
                symbol=symbol,
                count=count,
                payout=PAYTABLE[symbol][count] * line_bet,
                positions=[(rows[reel], reel) for reel in range(start, start + count)],
            )
        )

    scatter_positions = [
        (row, reel)
        for row, symbols in enumerate(window)
        for reel, symbol in enumerate(symbols)
        if symbol == SCATTER
    ]
    scatter_count = len(scatter_positions)
    scatter = ScatterWin(
        count=scatter_count,
        payout=SCATTER_PAYS.get(scatter_count, 0) * bet,
        positions=scatter_positions,
    )

    total_win = sum(win.payout for win in line_wins) + scatter.payout
    return SpinResult(
        bet=bet,
        line_bet=line_bet,
        stops=list(stops),
        window=window,
        line_wins=line_wins,
        scatter=scatter,
        total_win=total_win,
    )
