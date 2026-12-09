import { formatAmount, type SpinOutcome } from "@/lib/api";

export default function ResultSummary({ outcome }: { outcome: SpinOutcome }) {
  return (
    <div aria-label="Result" className="result">
      <p className="total">
        {outcome.total_win > 0 ? `Win: ${formatAmount(outcome.total_win)}` : "No win"}
      </p>
      <ul>
        {outcome.line_wins.map((win) => (
          <li key={win.line}>
            Line {win.line}: {win.count} × {win.symbol} pays {formatAmount(win.payout)}
          </li>
        ))}
        {outcome.scatter.payout > 0 && (
          <li>
            {outcome.scatter.count} × SCATTER pays {formatAmount(outcome.scatter.payout)}
          </li>
        )}
      </ul>
    </div>
  );
}
