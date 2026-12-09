import type { SpinResult } from "@/lib/api";

const EMPTY_SCATTER = { count: 0, payout: 0, positions: [] };

/** Matches the backend for stops [0, 0, 0, 0, 0] at bet 1.00. */
export const illustrationSpin: SpinResult = {
  bet: 100,
  line_bet: 5,
  stops: [0, 0, 0, 0, 0],
  window: [
    ["SEVEN", "BELL", "A", "K", "Q"],
    ["BELL", "A", "K", "J", "A"],
    ["A", "CHERRY", "Q", "A", "J"],
  ],
  line_wins: [
    {
      line: 5,
      symbol: "A",
      count: 3,
      payout: 10,
      positions: [
        [2, 0],
        [1, 1],
        [0, 2],
      ],
    },
  ],
  scatter: EMPTY_SCATTER,
  total_win: 10,
  balance: 910,
};

/** Three scatters plus a line win (stops [12, 13, 13, 1, 1]). */
export const scatterSpin: SpinResult = {
  bet: 100,
  line_bet: 5,
  stops: [12, 13, 13, 1, 1],
  window: [
    ["SCATTER", "SCATTER", "SCATTER", "J", "A"],
    ["Q", "A", "BELL", "A", "J"],
    ["A", "BELL", "A", "BELL", "K"],
  ],
  line_wins: [
    {
      line: 15,
      symbol: "A",
      count: 4,
      payout: 40,
      positions: [
        [2, 0],
        [1, 1],
        [2, 2],
        [1, 3],
      ],
    },
  ],
  scatter: {
    count: 3,
    payout: 200,
    positions: [
      [0, 0],
      [0, 1],
      [0, 2],
    ],
  },
  total_win: 240,
  balance: 1140,
};

/** Two scatters (no scatter pay) and no line wins. */
export const losingSpin: SpinResult = {
  bet: 100,
  line_bet: 5,
  stops: [12, 13, 0, 0, 0],
  window: [
    ["SCATTER", "SCATTER", "A", "K", "Q"],
    ["Q", "A", "K", "J", "A"],
    ["A", "BELL", "Q", "A", "J"],
  ],
  line_wins: [],
  scatter: {
    count: 2,
    payout: 0,
    positions: [
      [0, 0],
      [0, 1],
    ],
  },
  total_win: 0,
  balance: 900,
};

/** The 20 paylines from backend/game/config.py (row per reel, 0 = top). */
export const paylines: number[][] = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2],
  [2, 2, 1, 0, 0],
  [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1],
  [1, 0, 1, 2, 1],
  [1, 2, 1, 0, 1],
  [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2],
  [0, 1, 0, 1, 0],
  [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1],
  [1, 1, 2, 1, 1],
  [0, 0, 2, 0, 0],
  [2, 2, 0, 2, 2],
  [0, 2, 0, 2, 0],
];

/** The parts of GET /api/game the screen reads. */
export const gameInfo = { paylines, scatter_pays: { "3": 2, "4": 10, "5": 50 } };
