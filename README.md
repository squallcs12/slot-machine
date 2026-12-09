# Sunrise Sevens — spin evaluation

A small service that produces a spin for the *Sunrise Sevens* slot game and
calculates the win, plus a minimal screen to drive it.

- **backend/**: Django + Django REST Framework. Owns the game rules, RNG and evaluation.
- **frontend/**: Next.js (App Router). Calls the backend through a Next.js rewrite (`/api/*`), so there is no CORS setup.

## Run it

```bash
docker compose up --build
```

- Screen: http://localhost:3000
- API: http://localhost:8000/api/game/ and `POST http://localhost:8000/api/spin/`

Without Docker:

```bash
# backend
cd backend && python -m venv .venv && . .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python manage.py runserver

# frontend (second terminal)
cd frontend && npm ci && npm run dev
```

## API

All amounts are **integer minor units** (cents). `bet` is the **total bet**;
the line bet is `bet / 20`.

`POST /api/spin/` with `{"bet": 100}` returns:

```json
{
  "bet": 100,
  "line_bet": 5,
  "stops": [0, 0, 0, 0, 0],
  "window": [["SEVEN","BELL","A","K","Q"], ["BELL","A","K","J","A"], ["A","CHERRY","Q","A","J"]],
  "line_wins": [{"line": 5, "symbol": "A", "count": 3, "payout": 10, "positions": [[2,0],[1,1],[0,2]]}],
  "scatter": {"count": 0, "payout": 0, "positions": []},
  "total_win": 10
}
```

`window[row][reel]`, `positions` are `[row, reel]`. Invalid bets return `400`
with `{"bet": ["..."]}`. `GET /api/game/` returns the paytable, paylines and bet limits.

## Decisions and assumptions

The spec was handed over as-is. These are the gaps and how I filled them. All
game data lives in `backend/game/config.py`.

| Gap in the spec | Decision |
| --- | --- |
| "20 paylines" but none defined | A common 20-line layout, listed in `config.py`. **Needs product confirmation**; it changes RTP. |
| Which strip index is shown | `stop` = index shown in the top row, strips wrap. This reproduces the spec's illustration exactly (all stops `0`). |
| WILD-only line (WILD has no paytable entry) | Each paying symbol is tried with WILD substituting; the **highest-paying interpretation** wins. A line of 5 WILDs pays as 5 × SEVEN. |
| More than one win on a line | Only the highest win per line is paid. Line wins and scatter wins are added together. |
| SCATTER on a line | Breaks the line (WILD doesn't substitute for it). Scatters pay on the total bet, in addition to line wins. |
| Money representation | Integer minor units, no floats. Total bet must be a multiple of 20 (one unit per line). Range 20–10 000. |
| RNG | `secrets` (OS CSPRNG), isolated in `game/rng.py` so a certified RNG can replace it. |

**Out of scope, on purpose:** balance, debit/credit, and persistence. The spec
says a game server owns the wallet, so this service is stateless. In
production I'd add:
- a round ID and an idempotency key, so a retried request can't pay twice;
- an audit log of stops and results;
- authentication between the game server and this service;
- an RTP / volatility simulation, to check the math against the target before go-live.

## Quality gates

| | Command | Gate |
| --- | --- | --- |
| Backend tests | `cd backend && pytest` | 100% statement + **branch** coverage, all through the HTTP API (`APIClient`). RNG is patched to force reel stops, so every expected payout can be checked by hand. |
| Frontend tests | `cd frontend && npm run test:coverage` | 100% statements / branches / functions / lines, all from **screen tests** (React Testing Library rendering the page, `fetch` mocked). |
| Lint / format | `pre-commit run --all-files` | ruff (check + format), eslint, prettier, tsc |

### Pre-commit

```bash
pip install pre-commit
npm --prefix frontend ci
pre-commit install          # installs pre-commit and pre-push hooks
```

- **On commit**: whitespace/EOF/YAML/JSON checks, ruff, eslint, prettier, tsc.
- **On push**: both coverage suites, run in the compose images (`docker compose build` once first).
