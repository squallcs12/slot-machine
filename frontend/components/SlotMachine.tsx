"use client";

import { useState } from "react";

import { formatAmount, spin, type SpinResult } from "@/lib/api";

// Total bet levels in minor units. Each is a multiple of the 20 paylines.
const BET_LEVELS = [20, 40, 100, 200, 500, 1000];
const DEFAULT_LEVEL = 2;
const REELS = 5;
const ROWS = 3;

function winningCells(result: SpinResult | null): Set<string> {
  const cells = new Set<string>();
  if (!result) return cells;
  for (const win of result.line_wins) {
    for (const [row, reel] of win.positions) cells.add(`${row}-${reel}`);
  }
  if (result.scatter.payout > 0) {
    for (const [row, reel] of result.scatter.positions) cells.add(`${row}-${reel}`);
  }
  return cells;
}

export default function SlotMachine() {
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const [result, setResult] = useState<SpinResult | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bet = BET_LEVELS[level];
  const highlighted = winningCells(result);

  async function handleSpin() {
    setSpinning(true);
    setError(null);
    try {
      setResult(await spin(bet));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Spin failed");
    } finally {
      setSpinning(false);
    }
  }

  return (
    <section className="machine" aria-label="Sunrise Sevens">
      <h1>Sunrise Sevens</h1>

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
                  {result ? result.window[row][reel] : "?"}
                </div>
              );
            })}
          </div>
        ))}
        {result && result.line_wins.length > 0 && (
          <svg
            className="paylines"
            viewBox={`0 0 ${REELS} ${ROWS}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {result.line_wins.map((win) => (
              <polyline
                key={win.line}
                data-testid={`payline-${win.line}`}
                points={win.positions.map(([row, reel]) => `${reel + 0.5},${row + 0.5}`).join(" ")}
              />
            ))}
          </svg>
        )}
      </div>

      <div className="controls">
        <button
          type="button"
          onClick={() => setLevel(level - 1)}
          disabled={spinning || level === 0}
        >
          Bet down
        </button>
        <output aria-label="Bet">Bet: {formatAmount(bet)}</output>
        <button
          type="button"
          onClick={() => setLevel(level + 1)}
          disabled={spinning || level === BET_LEVELS.length - 1}
        >
          Bet up
        </button>
        <button type="button" className="spin" onClick={handleSpin} disabled={spinning}>
          {spinning ? "Spinning…" : "Spin"}
        </button>
      </div>

      {error && <p role="alert">{error}</p>}

      {result && (
        <div aria-label="Result" className="result">
          <p className="total">
            {result.total_win > 0 ? `Win: ${formatAmount(result.total_win)}` : "No win"}
          </p>
          <ul>
            {result.line_wins.map((win) => (
              <li key={win.line}>
                Line {win.line}: {win.count} × {win.symbol} pays {formatAmount(win.payout)}
              </li>
            ))}
            {result.scatter.payout > 0 && (
              <li>
                {result.scatter.count} × SCATTER pays {formatAmount(result.scatter.payout)}
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
