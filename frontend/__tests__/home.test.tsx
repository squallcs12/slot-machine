import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Home from "@/app/page";
import { getToken, setToken } from "@/lib/api";

import { gameInfo, illustrationSpin, losingSpin, scatterSpin } from "@/test-utils/fixtures";
import { cells, highlightedCells, jsonResponse, noContent } from "@/test-utils/helpers";

// gameMock answers GET /api/game (the help popup), meMock GET /api/me; fetchMock answers
// everything else (spin, login, logout).
const fetchMock = jest.fn();
const gameMock = jest.fn();
const meMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  gameMock.mockReset().mockResolvedValue(jsonResponse(gameInfo));
  meMock.mockReset().mockResolvedValue(jsonResponse({ username: "alice", balance: 1000 }));
  localStorage.clear();
  global.fetch = ((url: string, init?: RequestInit) => {
    if (url === "/api/game") return gameMock();
    if (url === "/api/me") return meMock(url, init);
    return fetchMock(url, init);
  }) as typeof fetch;
});

/** Render with a stored token, as for a returning player, and wait for the controls. */
async function renderSignedIn() {
  setToken("tok");
  render(<Home />);
  await screen.findByRole("button", { name: "Spin" });
}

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

  it("opens a help popup with how to win and every payline", async () => {
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Help" }));

    const dialog = await screen.findByRole("dialog", { name: "How to win" });
    expect(within(dialog).getByText(/fixed path across the 5 reels/)).toBeInTheDocument();
    expect(within(dialog).getByText(/all 20 lines/)).toBeInTheDocument();
    expect(within(dialog).getByText(/3 pay 2× your total bet, 4 pay 10×/)).toBeInTheDocument();
    expect(await within(dialog).findAllByRole("listitem", { name: /^Payline / })).toHaveLength(20);
    expect(screen.getByTestId("payline-info-1")).toHaveAttribute(
      "points",
      "0.5,1.5 1.5,1.5 2.5,1.5 3.5,1.5 4.5,1.5",
    );
    expect(screen.getByTestId("payline-info-4")).toHaveAttribute(
      "points",
      "0.5,0.5 1.5,1.5 2.5,2.5 3.5,1.5 4.5,0.5",
    );
  });

  it("closes the help popup with the Close button or Escape, and loads the game once", async () => {
    render(<Home />);
    const help = screen.getByRole("button", { name: "Help" });

    await userEvent.click(help);
    await screen.findByRole("dialog", { name: "How to win" });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(help);
    expect(screen.getByRole("dialog", { name: "How to win" })).toBeInTheDocument();
    await userEvent.keyboard("a"); // other keys leave it open
    expect(screen.getByRole("dialog", { name: "How to win" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    expect(gameMock).toHaveBeenCalledTimes(1);
  });

  it("shows an error in the help popup when the game cannot be loaded, and retries", async () => {
    gameMock.mockResolvedValueOnce(jsonResponse({}, 500));
    render(<Home />);
    const help = screen.getByRole("button", { name: "Help" });

    await userEvent.click(help);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load the game (HTTP 500)",
    );
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(help);

    expect(await screen.findAllByRole("listitem", { name: /^Payline / })).toHaveLength(20);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("links a logged-in player to the history page", async () => {
    await renderSignedIn();

    expect(screen.getByRole("link", { name: "History" })).toHaveAttribute("href", "/history");
  });

  it("does not offer the history page to a visitor", async () => {
    render(<Home />);

    await screen.findByRole("button", { name: "Log in" });
    expect(screen.queryByRole("link", { name: "History" })).not.toBeInTheDocument();
  });

  it("spins, posts the bet and shows the window, line wins and highlights", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(illustrationSpin));
    await renderSignedIn();

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(fetchMock).toHaveBeenCalledWith("/api/spin", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Token tok",
        "Idempotency-Key": expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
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

  describe("idempotency key", () => {
    let keys: string[];

    function spinKeys(): string[] {
      return fetchMock.mock.calls
        .filter(([url]) => url === "/api/spin")
        .map(([, init]) => init.headers["Idempotency-Key"]);
    }

    beforeEach(() => {
      let n = 0;
      keys = [];
      jest.spyOn(crypto, "randomUUID").mockImplementation(() => {
        n += 1;
        const key =
          `00000000-0000-0000-0000-00000000000${n}` as `${string}-${string}-${string}-${string}-${string}`;
        keys.push(key);
        return key;
      });
    });

    afterEach(() => jest.restoreAllMocks());

    it("uses a new key for each spin once the server has answered", async () => {
      fetchMock.mockResolvedValue(jsonResponse(illustrationSpin));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Spin" }));
      await userEvent.click(screen.getByRole("button", { name: "Spin" }));

      expect(spinKeys()).toEqual(keys);
      expect(new Set(spinKeys()).size).toBe(2);
    });

    it("retries with the same key after a network failure, so it cannot play twice", async () => {
      fetchMock
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce(jsonResponse(illustrationSpin));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Spin" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Failed to fetch");
      await userEvent.click(screen.getByRole("button", { name: "Spin" }));

      expect(await screen.findByLabelText("Result")).toBeInTheDocument();
      expect(spinKeys()).toEqual([keys[0], keys[0]]);
      expect(keys).toHaveLength(1);
    });

    it("retries with the same key after a server error", async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({}, 502))
        .mockResolvedValueOnce(jsonResponse(illustrationSpin));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Spin" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Spin failed (HTTP 502)");
      await userEvent.click(screen.getByRole("button", { name: "Spin" }));

      expect(await screen.findByLabelText("Result")).toBeInTheDocument();
      expect(spinKeys()).toEqual([keys[0], keys[0]]);
    });

    it("uses a new key after the server refuses a spin", async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ bet: ["Insufficient balance."] }, 400))
        .mockResolvedValueOnce(jsonResponse(illustrationSpin));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Spin" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Insufficient balance.");
      await userEvent.click(screen.getByRole("button", { name: "Spin" }));

      expect(await screen.findByLabelText("Result")).toBeInTheDocument();
      expect(spinKeys()).toEqual(keys);
      expect(keys).toHaveLength(2);
    });

    it("uses a new key when the bet changes after a failure", async () => {
      fetchMock
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce(jsonResponse(illustrationSpin));
      await renderSignedIn();

      await userEvent.click(screen.getByRole("button", { name: "Spin" }));
      await screen.findByRole("alert");
      await userEvent.click(screen.getByRole("button", { name: "Bet up" }));
      await userEvent.click(screen.getByRole("button", { name: "Spin" }));

      expect(await screen.findByLabelText("Result")).toBeInTheDocument();
      expect(spinKeys()).toEqual(keys);
      expect(keys).toHaveLength(2);
    });
  });
});
