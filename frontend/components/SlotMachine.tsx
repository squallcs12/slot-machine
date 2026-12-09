"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import LoginForm from "@/components/LoginForm";
import PaylinesHelp from "@/components/PaylinesHelp";
import ReelWindow from "@/components/ReelWindow";
import ResultSummary from "@/components/ResultSummary";
import {
  ApiError,
  clearToken,
  fetchMe,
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

export default function SlotMachine() {
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const [result, setResult] = useState<SpinOutcome | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [checking, setChecking] = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  // Sent with a spin so that retrying it cannot play twice; kept while the outcome is unknown.
  const pendingKey = useRef<string | null>(null);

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

  // A different bet is a different spin, so it gets a new key.
  function changeLevel(next: number) {
    pendingKey.current = null;
    setLevel(next);
  }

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
  }

  async function handleSpin() {
    setSpinning(true);
    setError(null);
    pendingKey.current ??= crypto.randomUUID();
    try {
      const next = await spin(bet, pendingKey.current);
      pendingKey.current = null;
      setResult(next);
      setBalance(next.balance);
    } catch (err) {
      // A reply below 500 means the server decided; no reply or a 5xx means we cannot know
      // whether the spin was played, so the next click retries it with the same key.
      if (err instanceof ApiError && err.status < 500) pendingKey.current = null;
      if (err instanceof ApiError && err.status === 401) {
        clearToken();
        setUsername(null);
        setResult(null);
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
        <PaylinesHelp />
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
            <Link href="/history">History</Link>
            <button type="button" onClick={handleLogout}>
              Log out
            </button>
          </div>
        )}
      </header>

      <h1>Sunrise Sevens</h1>

      <ReelWindow outcome={result} />

      {checking && <p>Loading…</p>}
      {!checking && username === null && <p className="hint">Log in to play.</p>}
      {!checking && username !== null && (
        <div className="controls">
          <button
            type="button"
            onClick={() => changeLevel(level - 1)}
            disabled={spinning || level === 0}
          >
            Bet down
          </button>
          <output aria-label="Bet">Bet: {formatAmount(bet)}</output>
          <button
            type="button"
            onClick={() => changeLevel(level + 1)}
            disabled={spinning || level === BET_LEVELS.length - 1}
          >
            Bet up
          </button>
          <button type="button" className="spin" onClick={handleSpin} disabled={spinning}>
            {spinning ? "Spinning…" : "Spin"}
          </button>
        </div>
      )}

      {error && <p role="alert">{error}</p>}

      {result && <ResultSummary outcome={result} />}
    </section>
  );
}
