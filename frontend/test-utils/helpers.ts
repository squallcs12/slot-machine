import { screen } from "@testing-library/react";

export function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

export const noContent = {
  ok: true,
  status: 204,
  json: () => Promise.reject(new SyntaxError()),
} as Response;

export function cells(): string[] {
  return screen.getAllByRole("gridcell").map((cell) => cell.textContent ?? "");
}

/** Indexes of the highlighted cells, numbered row * 5 + reel. */
export function highlightedCells(): string[] {
  return screen
    .getAllByRole("gridcell")
    .map((cell, index) => (cell.getAttribute("aria-selected") === "true" ? index : -1))
    .filter((index) => index >= 0)
    .map(String);
}
