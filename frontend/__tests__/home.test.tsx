import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Home from "@/app/page";
import { getToken, setToken } from "@/lib/api";

import { illustrationSpin, losingSpin, paylines, scatterSpin } from "@/test-utils/fixtures";

// gameMock answers GET /api/game (paylines), meMock GET /api/me; fetchMock answers
// everything else (spin, login, logout).
const fetchMock = jest.fn();
const gameMock = jest.fn();
const meMock = jest.fn();
const historyMock = jest.fn();

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as Response;
}

function cells(): string[] {
  return screen.getAllByRole("gridcell").map((cell) => cell.textContent ?? "");
}

function highlightedCells(): string[] {
  return screen
    .getAllByRole("gridcell")
    .map((cell, index) => (cell.getAttribute("aria-selected") === "true" ? index : -1))
    .filter((index) => index >= 0)
    .map(String);
}

beforeEach(() => {
  fetchMock.mockReset();
  gameMock.mockReset().mockResolvedValue(jsonResponse({ paylines }));
  meMock.mockReset().mockResolvedValue(jsonResponse({ username: "alice", balance: 1000 }));
  historyMock.mockReset().mockResolvedValue(jsonResponse({ count: 0, next: null, results: [] }));
  localStorage.clear();
  global.fetch = ((url: string, init?: RequestInit) => {
    if (url === "/api/game") return gameMock();
    if (url === "/api/me") return meMock(url, init);
    if (url.startsWith("/api/history")) return historyMock(url);
    return fetchMock(url, init);
  }) as typeof fetch;
});

/** Render with a stored token, as for a returning player, and wait for the controls. */
async function renderSignedIn() {
  setToken("tok");
  render(<Home />);
  await screen.findByRole("button", { name: "Spin" });
  await waitFor(() => expect(screen.queryByText("Loading history…")).not.toBeInTheDocument());
}

const noContent = {
  ok: true,
  status: 204,
  json: () => Promise.reject(new SyntaxError()),
} as Response;

describe("Home screen", () => {
  it("shows an empty 5x3 window, the balance and the default bet before the first spin", async () => {
    await renderSignedIn();

    expect(screen.getByRole("heading", { name: "Sunrise Sevens" })).toBeInTheDocument();
    expect(cells()).toEqual(Array(15).fill("?"));
    expect(screen.getByText("Player: alice")).toBeInTheDocument();
    expect(screen.getByLabelText("Balance")).toHaveTextContent("Balance: 10.00");
    expect(screen.getByLabelText("Bet")).toHaveTextContent("Bet: 1.00");
    expect(screen.queryByLabelText("Result")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows every payline before the first spin", async () => {
    render(<Home />);

    expect(await screen.findAllByRole("listitem")).toHaveLength(20);
    expect(screen.getByTestId("payline-info-1")).toHaveAttribute(
      "points",
      "0.5,1.5 1.5,1.5 2.5,1.5 3.5,1.5 4.5,1.5",
    );
    expect(screen.getByTestId("payline-info-4")).toHaveAttribute(
      "points",
      "0.5,0.5 1.5,1.5 2.5,2.5 3.5,1.5 4.5,0.5",
    );
    expect(screen.getByRole("listitem", { name: "Payline 20" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Result")).not.toBeInTheDocument();
  });

  it("shows an error when the paylines cannot be loaded", async () => {
    gameMock.mockResolvedValue(jsonResponse({}, 500));
    render(<Home />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load paylines (HTTP 500)",
    );
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("spins, posts the bet and shows the window, line wins and highlights", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(illustrationSpin));
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(fetchMock).toHaveBeenCalledWith("/api/spin", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Token tok" },
      body: JSON.stringify({ bet: 100 }),
    });
    expect(screen.getByLabelText("Balance")).toHaveTextContent("Balance: 9.10");
    expect(cells().slice(0, 5)).toEqual(["SEVEN", "BELL", "A", "K", "Q"]);
    const result = screen.getByLabelText("Result");
    expect(within(result).getByText("Win: 0.10")).toBeInTheDocument();
    expect(within(result).getByText("Line 5: 3 × A pays 0.10")).toBeInTheDocument();
    // Cells are numbered row * 5 + reel: (2,0)=10, (1,1)=6, (0,2)=2.
    expect(highlightedCells()).toEqual(["2", "6", "10"]);
    // Cell centres as reel+0.5,row+0.5: line 5 runs bottom-left up to top-middle.
    expect(screen.getByTestId("payline-5")).toHaveAttribute("points", "0.5,2.5 1.5,1.5 2.5,0.5");
  });

  it("highlights paying scatters and lists the scatter win", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(scatterSpin));
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    const result = screen.getByLabelText("Result");
    expect(within(result).getByText("Win: 2.40")).toBeInTheDocument();
    expect(within(result).getByText("Line 15: 4 × A pays 0.40")).toBeInTheDocument();
    expect(within(result).getByText("3 × SCATTER pays 2.00")).toBeInTheDocument();
    expect(highlightedCells()).toEqual(["0", "1", "2", "6", "8", "10", "12"]);
    expect(screen.getByTestId("payline-15")).toHaveAttribute(
      "points",
      "0.5,2.5 1.5,1.5 2.5,2.5 3.5,1.5",
    );
  });

  it("shows 'No win' and does not highlight non-paying scatters", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(losingSpin));
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(screen.getByText("No win")).toBeInTheDocument();
    expect(screen.queryByText(/SCATTER pays/)).not.toBeInTheDocument();
    expect(highlightedCells()).toEqual([]);
    expect(screen.queryByTestId(/^payline-\d+$/)).not.toBeInTheDocument();
  });

  it("changes the bet within the allowed levels and sends it with the spin", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(illustrationSpin));
    await renderSignedIn();
    const down = screen.getByRole("button", { name: "Bet down" });
    const up = screen.getByRole("button", { name: "Bet up" });

    await userEvent.click(down);
    await userEvent.click(down);
    expect(screen.getByLabelText("Bet")).toHaveTextContent("Bet: 0.20");
    expect(down).toBeDisabled();

    for (let i = 0; i < 5; i += 1) await userEvent.click(up);
    expect(screen.getByLabelText("Bet")).toHaveTextContent("Bet: 10.00");
    expect(up).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ bet: 1000 });
  });

  it("disables controls while a spin is in flight", async () => {
    let resolve: (value: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(screen.getByRole("button", { name: "Spinning…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bet up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bet down" })).toBeDisabled();

    resolve(jsonResponse(illustrationSpin));
    expect(await screen.findByRole("button", { name: "Spin" })).toBeEnabled();
  });

  it("shows the backend's validation message", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ bet: ["Bet must be a multiple of 20."] }, 400));
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Bet must be a multiple of 20.");
  });

  it("shows a generic message when the error body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: () => Promise.reject(new SyntaxError("Unexpected token")),
    } as Response);
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Spin failed (HTTP 502)");
  });

  it("shows the network error and clears it on the next successful spin", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse(illustrationSpin));
    await renderSignedIn();
    const spinButton = screen.getByRole("button", { name: "Spin" });

    await userEvent.click(spinButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to fetch");

    await userEvent.click(spinButton);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to a generic message for non-Error rejections", async () => {
    fetchMock.mockRejectedValueOnce("boom");
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Spin failed");
  });

  it("asks a visitor to log in instead of showing the controls", async () => {
    render(<Home />);

    expect(await screen.findByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByText("Log in to play.")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Log in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Spin" })).not.toBeInTheDocument();
    expect(cells()).toEqual(Array(15).fill("?"));
    expect(await screen.findByRole("list", { name: "Paylines" })).toBeInTheDocument();
    expect(meMock).not.toHaveBeenCalled();
  });

  it("opens and closes the login form from the top-right button", async () => {
    render(<Home />);
    const toggle = await screen.findByRole("button", { name: "Log in" });

    await userEvent.click(toggle);
    expect(screen.getByRole("form", { name: "Log in" })).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle);
    expect(screen.queryByRole("form", { name: "Log in" })).not.toBeInTheDocument();
  });

  it("logs in, stores the token and shows the player's balance", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ token: "abc123", username: "alice", balance: 2500 }),
    );
    render(<Home />);

    await userEvent.click(await screen.findByRole("button", { name: "Log in" }));
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText("Password"), "s3cret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("button", { name: "Spin" })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "s3cret" }),
    });
    expect(getToken()).toBe("abc123");
    expect(screen.getByText("Player: alice")).toBeInTheDocument();
    expect(screen.getByLabelText("Balance")).toHaveTextContent("Balance: 25.00");
  });

  it("shows why a login failed and stays on the form", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "Invalid username or password." }, 400));
    render(<Home />);

    await userEvent.click(await screen.findByRole("button", { name: "Log in" }));
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid username or password.");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(getToken()).toBeNull();
  });

  it("drops a stored token the server no longer accepts", async () => {
    meMock.mockResolvedValue(jsonResponse({ detail: "Invalid token." }, 401));
    setToken("stale");
    render(<Home />);

    expect(await screen.findByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it("logs out and forgets the token and the last result", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(illustrationSpin));
    await renderSignedIn();
    await userEvent.click(screen.getByRole("button", { name: "Spin" }));
    fetchMock.mockResolvedValueOnce(noContent);

    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/auth/logout", {
      method: "POST",
      headers: { Authorization: "Token tok" },
      body: undefined,
    });
    expect(getToken()).toBeNull();
    expect(screen.queryByLabelText("Result")).not.toBeInTheDocument();
    expect(cells()).toEqual(Array(15).fill("?"));
  });

  it("logs out locally even if the server cannot be reached", async () => {
    await renderSignedIn();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await userEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it("sends the player back to the login form when the session expires mid-play", async () => {
    await renderSignedIn();
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "Invalid token." }, 401));

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Your session has expired");
    expect(getToken()).toBeNull();
  });

  it("shows the rate-limit message and keeps the player logged in", async () => {
    await renderSignedIn();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ detail: "Request was throttled. Expected available in 1 second." }, 429),
    );

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Request was throttled. Expected available in 1 second.",
    );
    expect(screen.getByLabelText("Balance")).toHaveTextContent("Balance: 10.00");
    expect(screen.getByRole("button", { name: "Spin" })).toBeEnabled();
    expect(getToken()).toBe("tok");
  });

  it("shows the backend's message when the balance is too low", async () => {
    await renderSignedIn();
    fetchMock.mockResolvedValueOnce(jsonResponse({ bet: ["Insufficient balance."] }, 400));

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Insufficient balance.");
    expect(screen.getByLabelText("Balance")).toHaveTextContent("Balance: 10.00");
  });

  describe("spin history", () => {
    const playedAt = "2026-12-09T10:00:00Z";
    const time = new Date(playedAt).toLocaleTimeString();
    const winning = { id: 12, created_at: playedAt, balance_after: 910, result: illustrationSpin };
    const losing = { id: 11, created_at: playedAt, balance_after: 900, result: losingSpin };

    function historyPage(results: unknown[], next: string | null = null) {
      return jsonResponse({ count: results.length, next, results });
    }

    it("tells a new player they have no spins yet", async () => {
      await renderSignedIn();

      expect(screen.getByLabelText("Spin history")).toHaveTextContent("No spins yet.");
      expect(historyMock).toHaveBeenCalledWith("/api/history?page=1");
    });

    it("lists past spins with their bet and win", async () => {
      historyMock.mockResolvedValue(historyPage([winning, losing]));
      await renderSignedIn();

      const list = within(screen.getByLabelText("Spin history"));
      expect(
        list.getByRole("button", { name: `#12 · ${time} · Bet 1.00 · Win 0.10` }),
      ).toBeInTheDocument();
      expect(
        list.getByRole("button", { name: `#11 · ${time} · Bet 1.00 · No win` }),
      ).toBeInTheDocument();
      expect(list.queryByText("No spins yet.")).not.toBeInTheDocument();
    });

    it("shows a past spin on the reels again, with its highlights and payline", async () => {
      historyMock.mockResolvedValue(historyPage([winning, losing]));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: /^#12/ }));

      expect(cells().slice(0, 5)).toEqual(["SEVEN", "BELL", "A", "K", "Q"]);
      expect(highlightedCells()).toEqual(["2", "6", "10"]);
      expect(screen.getByTestId("payline-5")).toHaveAttribute("points", "0.5,2.5 1.5,1.5 2.5,0.5");
      expect(screen.getByText("Viewing past spin #12")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^#12/ })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: /^#11/ })).toHaveAttribute("aria-pressed", "false");
      expect(within(screen.getByLabelText("Result")).getByText("Win: 0.10")).toBeInTheDocument();
      // Looking back does not touch the wallet.
      expect(screen.getByLabelText("Balance")).toHaveTextContent("Balance: 10.00");
    });

    it("reloads the history after a new spin and stops showing the old one", async () => {
      historyMock.mockResolvedValueOnce(historyPage([losing]));
      await renderSignedIn();
      await userEvent.click(screen.getByRole("button", { name: /^#11/ }));
      expect(screen.getByText("Viewing past spin #11")).toBeInTheDocument();
      historyMock.mockResolvedValueOnce(historyPage([winning, losing]));
      fetchMock.mockResolvedValueOnce(jsonResponse(illustrationSpin));

      await userEvent.click(screen.getByRole("button", { name: "Spin" }));

      expect(await screen.findByRole("button", { name: /^#12/ })).toBeInTheDocument();
      expect(screen.queryByText(/Viewing past spin/)).not.toBeInTheDocument();
      expect(historyMock).toHaveBeenCalledTimes(2);
    });

    it("loads older spins on request", async () => {
      historyMock
        .mockResolvedValueOnce(historyPage([winning], "http://x/api/history/?page=2"))
        .mockResolvedValueOnce(historyPage([losing]));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Load more" }));

      expect(await screen.findByRole("button", { name: /^#11/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^#12/ })).toBeInTheDocument();
      expect(historyMock).toHaveBeenLastCalledWith("/api/history?page=2");
      expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    });

    it("shows an error when the history cannot be loaded", async () => {
      historyMock.mockResolvedValue(jsonResponse({}, 500));
      await renderSignedIn();

      expect(screen.getByRole("alert")).toHaveTextContent("Could not load your history (HTTP 500)");
      expect(screen.queryByText("No spins yet.")).not.toBeInTheDocument();
    });

    it("shows an error when older spins cannot be loaded", async () => {
      historyMock
        .mockResolvedValueOnce(historyPage([winning], "http://x/api/history/?page=2"))
        .mockResolvedValueOnce(jsonResponse({}, 500));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Load more" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your history");
      expect(screen.getByRole("button", { name: /^#12/ })).toBeInTheDocument();
    });

    it("is not shown, or fetched, until the player logs in", async () => {
      render(<Home />);

      await screen.findByRole("button", { name: "Log in" });
      expect(screen.queryByLabelText("Spin history")).not.toBeInTheDocument();
      expect(historyMock).not.toHaveBeenCalled();
    });

    it("disappears on logout, together with the replayed spin", async () => {
      historyMock.mockResolvedValue(historyPage([winning]));
      await renderSignedIn();
      await userEvent.click(screen.getByRole("button", { name: /^#12/ }));
      fetchMock.mockResolvedValueOnce(noContent);

      await userEvent.click(screen.getByRole("button", { name: "Log out" }));

      expect(await screen.findByRole("button", { name: "Log in" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Spin history")).not.toBeInTheDocument();
      expect(screen.queryByText(/Viewing past spin/)).not.toBeInTheDocument();
      expect(cells()).toEqual(Array(15).fill("?"));
    });
  });
});
