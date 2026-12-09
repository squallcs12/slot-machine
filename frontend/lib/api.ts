export type Position = [row: number, reel: number];

export interface LineWin {
  line: number;
  symbol: string;
  count: number;
  payout: number;
  positions: Position[];
}

export interface SpinResult {
  bet: number;
  line_bet: number;
  stops: number[];
  window: string[][];
  line_wins: LineWin[];
  scatter: { count: number; payout: number; positions: Position[] };
  total_win: number;
}

/** Amounts are integer minor units (cents), as returned by the backend. */
export async function spin(bet: number): Promise<SpinResult> {
  const response = await fetch("/api/spin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bet }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.bet?.[0] ?? `Spin failed (HTTP ${response.status})`);
  }
  return body as SpinResult;
}

export function formatAmount(minorUnits: number): string {
  return (minorUnits / 100).toFixed(2);
}
