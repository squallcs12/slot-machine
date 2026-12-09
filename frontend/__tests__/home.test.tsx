import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Home from "@/app/page";

import { illustrationSpin, losingSpin, paylines, scatterSpin } from "@/test-utils/fixtures";

// fetchMock answers POST /api/spin; gameMock answers GET /api/game (paylines).
const fetchMock = jest.fn();
const gameMock = jest.fn();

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
  global.fetch = ((url: string, init?: RequestInit) =>
    url === "/api/game" ? gameMock() : fetchMock(url, init)) as typeof fetch;
});

describe("Home screen", () => {
  it("shows an empty 5x3 window and the default bet before the first spin", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { name: "Sunrise Sevens" })).toBeInTheDocument();
    expect(cells()).toEqual(Array(15).fill("?"));
    expect(screen.getByLabelText("Bet")).toHaveTextContent("Bet: 1.00");
    expect(screen.queryByLabelText("Result")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows every payline before the first spin", async () => {
    render(<Home />);

    const list = await screen.findByRole("list", { name: "Paylines" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(20);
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
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(fetchMock).toHaveBeenCalledWith("/api/spin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bet: 100 }),
    });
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
    render(<Home />);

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
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(screen.getByText("No win")).toBeInTheDocument();
    expect(screen.queryByText(/SCATTER pays/)).not.toBeInTheDocument();
    expect(highlightedCells()).toEqual([]);
    expect(screen.queryByTestId(/^payline-\d+$/)).not.toBeInTheDocument();
  });

  it("changes the bet within the allowed levels and sends it with the spin", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(illustrationSpin));
    render(<Home />);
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
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(screen.getByRole("button", { name: "Spinning…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bet up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bet down" })).toBeDisabled();

    resolve(jsonResponse(illustrationSpin));
    expect(await screen.findByRole("button", { name: "Spin" })).toBeEnabled();
  });

  it("shows the backend's validation message", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ bet: ["Bet must be a multiple of 20."] }, 400));
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Bet must be a multiple of 20.");
  });

  it("shows a generic message when the error body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: () => Promise.reject(new SyntaxError("Unexpected token")),
    } as Response);
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Spin failed (HTTP 502)");
  });

  it("shows the network error and clears it on the next successful spin", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse(illustrationSpin));
    render(<Home />);
    const spinButton = screen.getByRole("button", { name: "Spin" });

    await userEvent.click(spinButton);
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to fetch");

    await userEvent.click(spinButton);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to a generic message for non-Error rejections", async () => {
    fetchMock.mockRejectedValueOnce("boom");
    render(<Home />);

    await userEvent.click(screen.getByRole("button", { name: "Spin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Spin failed");
  });
});
