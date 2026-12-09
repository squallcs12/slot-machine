import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import HistoryPage from "@/app/history/page";
import { setToken } from "@/lib/api";

import { illustrationSpin, losingSpin } from "@/test-utils/fixtures";
import { cells, highlightedCells, jsonResponse } from "@/test-utils/helpers";

const historyMock = jest.fn();

const playedAt = "2026-12-09T10:00:00Z";
const time = new Date(playedAt).toLocaleTimeString();
const winning = { id: 12, created_at: playedAt, balance_after: 910, result: illustrationSpin };
const losing = { id: 11, created_at: playedAt, balance_after: 900, result: losingSpin };

function page(results: unknown[], next: string | null = null) {
  return jsonResponse({ count: results.length, next, results });
}

beforeEach(() => {
  historyMock.mockReset().mockResolvedValue(page([]));
  localStorage.clear();
  setToken("tok");
  global.fetch = historyMock as typeof fetch;
});

async function renderHistory() {
  render(<HistoryPage />);
  await screen.findByLabelText("Spin history");
  await waitFor(() => expect(screen.queryByText("Loading history…")).not.toBeInTheDocument());
}

describe("History screen", () => {
  it("tells a new player they have no spins yet, and links back to the game", async () => {
    await renderHistory();

    expect(screen.getByRole("heading", { name: "Spin history" })).toBeInTheDocument();
    expect(screen.getByLabelText("Spin history")).toHaveTextContent("No spins yet.");
    expect(screen.getByRole("link", { name: /Back to the game/ })).toHaveAttribute("href", "/");
    expect(historyMock).toHaveBeenCalledWith("/api/history?page=1", expect.anything());
  });

  it("sends the player's token with the request", async () => {
    await renderHistory();

    expect(historyMock.mock.calls[0][1].headers).toEqual({ Authorization: "Token tok" });
  });

  it("lists past spins with their bet and win", async () => {
    historyMock.mockResolvedValue(page([winning, losing]));
    await renderHistory();

    const list = within(screen.getByLabelText("Spin history"));
    expect(
      list.getByRole("button", { name: `#12 · ${time} · Bet 1.00 · Win 0.10` }),
    ).toBeInTheDocument();
    expect(
      list.getByRole("button", { name: `#11 · ${time} · Bet 1.00 · No win` }),
    ).toBeInTheDocument();
    expect(list.queryByText("No spins yet.")).not.toBeInTheDocument();
  });

  it("shows an empty reel window until a spin is chosen", async () => {
    historyMock.mockResolvedValue(page([winning]));
    await renderHistory();

    expect(cells()).toEqual(Array(15).fill("?"));
    expect(screen.queryByText(/Viewing spin/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Result")).not.toBeInTheDocument();
  });

  it("shows a chosen spin on the reels again, with its highlights and payline", async () => {
    historyMock.mockResolvedValue(page([winning, losing]));
    await renderHistory();

    await userEvent.click(screen.getByRole("button", { name: /^#12/ }));

    expect(cells().slice(0, 5)).toEqual(["SEVEN", "BELL", "A", "K", "Q"]);
    expect(highlightedCells()).toEqual(["2", "6", "10"]);
    expect(screen.getByTestId("payline-5")).toHaveAttribute("points", "0.5,2.5 1.5,1.5 2.5,0.5");
    expect(screen.getByText("Viewing spin #12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^#12/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^#11/ })).toHaveAttribute("aria-pressed", "false");
    expect(within(screen.getByLabelText("Result")).getByText("Win: 0.10")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^#11/ }));

    expect(screen.getByText("Viewing spin #11")).toBeInTheDocument();
    expect(highlightedCells()).toEqual([]); // two scatters pay nothing, so nothing lights up
    expect(within(screen.getByLabelText("Result")).getByText("No win")).toBeInTheDocument();
  });

  it("loads older spins on request", async () => {
    historyMock
      .mockResolvedValueOnce(page([winning], "http://x/api/history/?page=2"))
      .mockResolvedValueOnce(page([losing]));
    await renderHistory();

    await userEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByRole("button", { name: /^#11/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^#12/ })).toBeInTheDocument();
    expect(historyMock).toHaveBeenLastCalledWith("/api/history?page=2", expect.anything());
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("asks a visitor to log in", async () => {
    historyMock.mockResolvedValue(jsonResponse({ detail: "Invalid token." }, 401));
    render(<HistoryPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Log in to see your history.");
    expect(screen.queryByText("No spins yet.")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the game/ })).toBeInTheDocument();
  });

  it("shows an error when the history cannot be loaded", async () => {
    historyMock.mockResolvedValue(jsonResponse({}, 500));
    render(<HistoryPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load your history (HTTP 500)",
    );
    expect(screen.queryByText("No spins yet.")).not.toBeInTheDocument();
  });

  it("shows an error when older spins cannot be loaded", async () => {
    historyMock
      .mockResolvedValueOnce(page([winning], "http://x/api/history/?page=2"))
      .mockResolvedValueOnce(jsonResponse({}, 500));
    await renderHistory();

    await userEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your history");
    expect(screen.getByRole("button", { name: /^#12/ })).toBeInTheDocument();
  });
});
