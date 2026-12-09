"use client";

import { useEffect, useState } from "react";

import { fetchGame, type GameInfo } from "@/lib/api";
import { pathPoints, REELS, ROWS } from "@/lib/layout";

/** A Help button that opens a popup explaining how to win, with every payline drawn. */
export default function PaylinesHelp() {
  const [open, setOpen] = useState(false);
  const [game, setGame] = useState<GameInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load the game definition the first time the popup opens (retry if that failed).
  useEffect(() => {
    if (!open || game !== null) return;
    fetchGame().then(
      (info) => {
        setGame(info);
        setError(null);
      },
      (err: Error) => setError(err.message),
    );
  }, [open, game]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button type="button" className="help-button" onClick={() => setOpen(true)}>
        Help
      </button>
      {open && (
        <div className="modal-backdrop">
          <div role="dialog" aria-modal="true" aria-label="How to win" className="modal">
            <button type="button" className="modal-close" onClick={() => setOpen(false)} autoFocus>
              Close
            </button>
            <h2>How to win</h2>
            <ul>
              <li>
                A <strong>payline</strong> is a fixed path across the 5 reels, one position per
                reel. Your bet is split evenly across all {game ? game.paylines.length : 20} lines.
              </li>
              <li>
                You win when 3, 4 or 5 matching symbols are in a row on a payline, counted from the
                first reel on the left.
              </li>
              <li>
                <strong>WILD</strong> stands in for any symbol except SCATTER.
              </li>
              <li>
                <strong>SCATTER</strong> pays from anywhere on the reels, not only on a payline
                {game &&
                  `: ${Object.entries(game.scatter_pays)
                    .map(([count, times]) => `${count} pay ${times}× your total bet`)
                    .join(", ")}`}
                .
              </li>
            </ul>
            <h3>Paylines</h3>
            {error && <p role="alert">{error}</p>}
            {!game && !error && <p>Loading…</p>}
            {game && (
              <ol aria-label="Paylines" className="paylines-list">
                {game.paylines.map((rows, index) => (
                  <li key={index} aria-label={`Payline ${index + 1}`}>
                    <svg viewBox={`0 0 ${REELS} ${ROWS}`} aria-hidden="true">
                      {Array.from({ length: REELS * ROWS }, (_, cell) => (
                        <rect
                          key={cell}
                          x={(cell % REELS) + 0.08}
                          y={Math.floor(cell / REELS) + 0.08}
                          width="0.84"
                          height="0.84"
                          rx="0.12"
                        />
                      ))}
                      <polyline
                        data-testid={`payline-info-${index + 1}`}
                        points={pathPoints(rows.map((row, reel) => [row, reel]))}
                      />
                    </svg>
                    <span>{index + 1}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
}
