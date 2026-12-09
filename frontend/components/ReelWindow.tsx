import { pathPoints, REELS, ROWS } from "@/lib/layout";
import type { SpinOutcome } from "@/lib/api";

function winningCells(outcome: SpinOutcome | null): Set<string> {
  const cells = new Set<string>();
  if (!outcome) return cells;
  for (const win of outcome.line_wins) {
    for (const [row, reel] of win.positions) cells.add(`${row}-${reel}`);
  }
  if (outcome.scatter.payout > 0) {
    for (const [row, reel] of outcome.scatter.positions) cells.add(`${row}-${reel}`);
  }
  return cells;
}

/** The 5x3 reel window of a spin, with its winning cells and payline paths marked. */
export default function ReelWindow({ outcome }: { outcome: SpinOutcome | null }) {
  const highlighted = winningCells(outcome);
  return (
    <div role="grid" aria-label="Reel window" className="window">
      {Array.from({ length: ROWS }, (_, row) => (
        <div role="row" key={row} className="row">
          {Array.from({ length: REELS }, (_, reel) => {
            const isWin = highlighted.has(`${row}-${reel}`);
            return (
              <div
                role="gridcell"
                key={reel}
                aria-selected={isWin}
                className={isWin ? "cell win" : "cell"}
              >
                {outcome ? outcome.window[row][reel] : "?"}
              </div>
            );
          })}
        </div>
      ))}
      {outcome && outcome.line_wins.length > 0 && (
        <svg
          className="paylines"
          viewBox={`0 0 ${REELS} ${ROWS}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {outcome.line_wins.map((win) => (
            <polyline
              key={win.line}
              data-testid={`payline-${win.line}`}
              points={pathPoints(win.positions)}
            />
          ))}
        </svg>
      )}
    </div>
  );
}
