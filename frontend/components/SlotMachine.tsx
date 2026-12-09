"use client";

import { useEffect, useState } from "react";

import LoginForm from "@/components/LoginForm";
import SpinHistory from "@/components/SpinHistory";
import {
  ApiError,
  clearToken,
  fetchMe,
  fetchPaylines,
  formatAmount,
  getToken,
  login,
  logout,
  spin,
  type SpinOutcome,
} from "@/lib/api";

// Total bet levels in minor units. Each is a multiple of the 20 paylines.
const BET_LEVELS = [20, 40, 100, 200, 500, 1000];
const DEFAULT_LEVEL = 2;
const REELS = 5;
const ROWS = 3;

/** SVG points (viewBox 0 0 REELS ROWS) through the centres of [row, reel] cells. */
function pathPoints(cells: [row: number, reel: number][]): string {
  return cells.map(([row, reel]) => `${reel + 0.5},${row + 0.5}`).join(" ");
}

function winningCells(result: SpinOutcome | null): Set<string> {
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
  const [result, setResult] = useState<SpinOutcome | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [spinCount, setSpinCount] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paylines, setPaylines] = useState<number[][]>([]);
  const [username, setUsername] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [checking, setChecking] = useState(true);
  const [showLogin, setShowLogin] = useState(false);

  useEffect(() => {
    fetchPaylines().then(setPaylines, (err: Error) => setError(err.message));
  }, []);

  // Restore the session from the stored token, if there is one.
  useEffect(() => {
    const restore = getToken()
      ? fetchMe()
          .then((player) => {
            setUsername(player.username);
            setBalance(player.balance);
          })
          .catch(clearToken)
      : Promise.resolve();
    restore.finally(() => setChecking(false));
  }, []);

  const bet = BET_LEVELS[level];
  const highlighted = winningCells(result);

  async function handleLogin(name: string, password: string) {
    const player = await login(name, password);
    setError(null);
    setShowLogin(false);
    setUsername(player.username);
    setBalance(player.balance);
  }

  async function handleLogout() {
    await logout().catch(() => undefined);
    setUsername(null);
    setResult(null);
    setViewing(null);
  }

  async function handleSpin() {
    setSpinning(true);
    setError(null);
    try {
      const next = await spin(bet);
      setResult(next);
      setViewing(null);
      setSpinCount((count) => count + 1);
      setBalance(next.balance);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setUsername(null);
        setResult(null);
        setViewing(null);
        setError("Your session has expired. Please log in again.");
      } else {
        setError(err instanceof Error ? err.message : "Spin failed");
      }
    } finally {
      setSpinning(false);
    }
  }

  return (
    <section className="machine" aria-label="Sunrise Sevens">
      <header className="topbar">
        {!checking && username === null && (
          <div className="login-menu">
            <button
              type="button"
              onClick={() => setShowLogin(!showLogin)}
              aria-expanded={showLogin}
            >
              Log in
            </button>
            {showLogin && <LoginForm onLogin={handleLogin} />}
          </div>
        )}
        {!checking && username !== null && (
          <div className="account">
            <span>Player: {username}</span>
            <output aria-label="Balance">Balance: {formatAmount(balance)}</output>
            <button type="button" onClick={handleLogout}>
              Log out
            </button>
          </div>
        )}
      </header>

      <h1>Sunrise Sevens</h1>

      {viewing !== null && <p className="viewing">Viewing past spin #{viewing}</p>}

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
                points={pathPoints(win.positions)}
              />
            ))}
          </svg>
        )}
      </div>

      {checking && <p>Loading…</p>}
      {!checking && username === null && <p className="hint">Log in to play.</p>}
      {!checking && username !== null && (
        <>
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
        </>
      )}

      {error && <p role="alert">{error}</p>}

      <ol aria-label="Paylines" className="paylines-list">
        {paylines.map((rows, index) => (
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

      {username !== null && (
        <SpinHistory
          refreshKey={spinCount}
          selectedId={viewing}
          onSelect={(id, outcome) => {
            setResult(outcome);
            setViewing(id);
          }}
        />
      )}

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
