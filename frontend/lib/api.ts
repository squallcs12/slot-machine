export type Position = [row: number, reel: number];

export interface LineWin {
  line: number;
  symbol: string;
  count: number;
  payout: number;
  positions: Position[];
}

export interface SpinOutcome {
  bet: number;
  line_bet: number;
  stops: number[];
  window: string[][];
  line_wins: LineWin[];
  scatter: { count: number; payout: number; positions: Position[] };
  total_win: number;
}

export interface SpinResult extends SpinOutcome {
  /** Wallet balance after this spin's debit and credit. */
  balance: number;
}

export interface HistoryItem {
  id: number;
  created_at: string;
  balance_after: number;
  result: SpinOutcome;
}

export interface HistoryPage {
  count: number;
  next: string | null;
  results: HistoryItem[];
}

const TOKEN_KEY = "sunrise-sevens-token";

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string): void => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = (): void => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface Player {
  username: string;
  /** Integer minor units (cents). */
  balance: number;
}

async function request<T>(
  path: string,
  fallback: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  const token = getToken();
  const response = await fetch(path, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Token ${token}` } : {}),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      body?.bet?.[0] ?? body?.detail ?? `${fallback} (HTTP ${response.status})`,
      response.status,
    );
  }
  return body as T;
}

/**
 * Amounts are integer minor units (cents), as returned by the backend. The key makes a retry of
 * the same spin safe: the server returns the original result instead of playing again.
 */
export const spin = (bet: number, idempotencyKey: string) =>
  request<SpinResult>("/api/spin", "Spin failed", {
    method: "POST",
    body: { bet },
    headers: { "Idempotency-Key": idempotencyKey },
  });

export async function login(username: string, password: string): Promise<Player> {
  const { token, ...player } = await request<Player & { token: string }>(
    "/api/auth/login",
    "Login failed",
    { method: "POST", body: { username, password } },
  );
  setToken(token);
  return player;
}

/** The parts of GET /api/game the screen uses. Each payline is the row (0 = top) on reels 1..5. */
export interface GameInfo {
  paylines: number[][];
  scatter_pays: Record<string, number>;
}

export const fetchGame = () => request<GameInfo>("/api/game", "Could not load the game");

export const fetchHistory = (page: number) =>
  request<HistoryPage>(`/api/history?page=${page}`, "Could not load your history");

export const fetchMe = () => request<Player>("/api/me", "Could not load your account");

export async function logout(): Promise<void> {
  try {
    await request("/api/auth/logout", "Logout failed", { method: "POST" });
  } finally {
    clearToken();
  }
}

export function formatAmount(minorUnits: number): string {
  return (minorUnits / 100).toFixed(2);
}
