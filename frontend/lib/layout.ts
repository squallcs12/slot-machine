export const REELS = 5;
export const ROWS = 3;

/** SVG points (viewBox 0 0 REELS ROWS) through the centres of [row, reel] cells. */
export function pathPoints(cells: [row: number, reel: number][]): string {
  return cells.map(([row, reel]) => `${reel + 0.5},${row + 0.5}`).join(" ");
}
