# Sunrise Sevens — spin evaluation

A small service that produces a spin for the *Sunrise Sevens* slot game and
calculates the win, plus a minimal screen to drive it.

- **backend/**: Django + Django REST Framework + PostgreSQL. Owns the game rules, RNG, evaluation, player logins and wallets.
- **frontend/**: Next.js (App Router). Calls the backend through a Next.js rewrite (`/api/*`), so there is no CORS setup.

## Run it

```bash
docker compose up --build
```

- Screen: http://localhost:3000 (the **Help** button explains how to win and shows every payline)
- Spin history: http://localhost:3000/history (log in first; pick a past spin to see it on the reels again)
- API: http://localhost:8000/api/game/ and `POST http://localhost:8000/api/spin/` (login required)
- Admin: http://localhost:8000/admin/

Players must log in to spin, and need balance to bet. Create a staff user, then create
players and top them up in the admin:

```bash
docker compose exec backend python manage.py createsuperuser
```

In the admin, **Users → Add user** creates a player (and an empty wallet). Open
**Game → Wallets** and edit the **Balance** column to top up. Balance is in minor units:
`1000` = 10.00.

Run the backend tests (they need the `db` service):

```bash
docker compose run --rm backend pytest
```

## API

All amounts are **integer minor units** (cents). `bet` is the **total bet**;
the line bet is `bet / 20`.

Send `Authorization: Token <token>` on everything except `GET /api/game/` and login.

| Endpoint | |
| --- | --- |
| `POST /api/auth/login/` `{username, password}` | `{token, username, balance}`; `400` on bad credentials, `409` / `503` at a session limit |
| `POST /api/auth/logout/` | `204`, invalidates the token |
| `GET /api/me/` | `{username, balance}`; `401` once the session has been idle too long |
| `POST /api/spin/` | below; `401` without a valid token, `429` if spinning faster than `MIN_SPIN_INTERVAL` |
| `GET /api/history/?page=N` | the player's own past spins, newest first: `{count, next, previous, results: [{id, created_at, balance_after, result}]}`, where `result` is the spin response without `balance` |

`POST /api/spin/` with `{"bet": 100}` debits the bet, credits the win and returns:

```json
{
  "bet": 100,
  "line_bet": 5,
  "stops": [0, 0, 0, 0, 0],
  "window": [["SEVEN","BELL","A","K","Q"], ["BELL","A","K","J","A"], ["A","CHERRY","Q","A","J"]],
  "line_wins": [{"line": 5, "symbol": "A", "count": 3, "payout": 10, "positions": [[2,0],[1,1],[0,2]]}],
  "scatter": {"count": 0, "payout": 0, "positions": []},
  "total_win": 10,
  "balance": 910
}
```

`window[row][reel]`, `positions` are `[row, reel]`. Invalid bets, and bets above the
balance (`"Insufficient balance."`), return `400` with `{"bet": ["..."]}`. `GET /api/game/` returns the paytable, paylines and bet limits.

## Health checks

Public and unauthenticated, at the root (not under `/api`, so they are not proxied by Next.js):

| Endpoint | Use | |
| --- | --- | --- |
| `GET /healthz/` | liveness | `200` while the process answers. Checks no dependencies, so a database or Redis outage never gets healthy pods restarted. |
| `GET /readyz/` | readiness | `200` when PostgreSQL and the cache (Redis) both work, otherwise `503` with `{"checks": {"database": "ok", "cache": "error"}}`. Details go to the log, not the response. |

```yaml
livenessProbe:
  httpGet: { path: /healthz/, port: 8000, httpHeaders: [{ name: Host, value: localhost }] }
readinessProbe:
  httpGet: { path: /readyz/, port: 8000, httpHeaders: [{ name: Host, value: localhost }] }
```

Kubernetes sends the pod IP as `Host`, which Django rejects unless it is in `DJANGO_ALLOWED_HOSTS`. Setting the header as above avoids having to allow every pod IP.

## Decisions and assumptions

The spec was handed over as-is. These are the gaps and how I filled them. All
game data lives in `backend/game/config.py`.

| Gap in the spec | Decision |
| --- | --- |
| "20 paylines" but none defined | A common 20-line layout, listed in `config.py`. **Needs product confirmation**; it changes RTP. |
| Which strip index is shown | `stop` = index shown in the top row, strips wrap. This reproduces the spec's illustration exactly (all stops `0`). |
| Where a winning run starts | The spec says "consecutive matching symbols on a payline, counted left to right" but not that the run must start at reel 1. I read it as **anchored at reel 1**, the usual slot convention: `BELL K WILD K J` pays nothing. Paying a run anywhere on the line would raise the RTP. |
| WILD-only line (WILD has no paytable entry) | Each paying symbol is tried with WILD substituting; the **highest-paying interpretation** wins. A line of 5 WILDs pays as 5 × SEVEN. |
| More than one win on a line | Only the highest win per line is paid. Line wins and scatter wins are added together. |
| SCATTER on a line | Breaks the line (WILD doesn't substitute for it). Scatters pay on the total bet, in addition to line wins. |
| Money representation | Integer minor units, no floats. Total bet must be a multiple of 20 (one unit per line). Range 20–10 000. |
| RNG | `secrets` (OS CSPRNG), isolated in `game/rng.py` so a certified RNG can replace it. |
| Auth (not in the spec) | Bearer token per login (`GameSession`). Players are created by staff in the admin; there is no self-signup. Logout deletes the session. |
| Concurrent sessions (not in the spec) | Three limits in `config.py`, each overridable by an environment variable of the same name: `MAX_SESSIONS_PER_PLAYER` (default 1), `MAX_ACTIVE_SESSIONS` across all players (default 100) and `SESSION_IDLE_TIMEOUT` in seconds (default 1800). A session is active until logout or until it has been idle for the timeout. At a limit a **new login is refused** (`409` per player, `503` system-wide); older sessions are never kicked. Staff can delete a stuck session under **Game → Game sessions**. |
| Spin rate limit (not in the spec) | Two DRF throttles (`game/throttles/`), both calculated from `config.py` settings that each have an env var of the same name. `MIN_SPIN_INTERVAL` (default 1.0 s) is the minimum time between two spins in one session. **Per player:** `MAX_SESSIONS_PER_PLAYER` spins per interval, i.e. `60 × sessions / interval` per minute (60 by default). **Per IP:** `MAX_PLAYERS_PER_IP` (default 10, e.g. one event on one wifi) spins per interval, i.e. `60 × players / interval` = 600 per minute by default. People sharing an IP are assumed to play together with one session each, so this is not multiplied by `MAX_SESSIONS_PER_PLAYER`. No minute-long bursts. Both are published as `spin_limit` in `GET /api/game/`. Over a limit: `429` with `Retry-After`. History lives in Django's cache: **Redis when `REDIS_URL` is set** (Compose does; set it for every pod when deploying, e.g. to ElastiCache) so all workers and pods share it, otherwise per-process local memory, which only suits a single process. Sessions, wallets and the login lock are in Postgres, so they are already shared. Invalid bets also count, since DRF throttles before validation. |
| Client IP for the IP limit | `NUM_PROXIES` (default `0`): only `REMOTE_ADDR` is trusted and `X-Forwarded-For` is ignored, so it can't be spoofed. Behind exactly one trusted reverse proxy that appends `X-Forwarded-For` (nginx, a load balancer), set `NUM_PROXIES=1`. **In this Docker setup the Next.js `/api` rewrite does not forward the client IP**, so Django sees the frontend container for everyone and the IP limit acts as one shared limit; per-IP limiting needs a real proxy in front. |
| Spin history (not in the spec) | Every spin that is played is stored with its full result as JSON, exactly as the player saw it, so it can be replayed on screen even if the game config changes later. Spins that are refused (bad bet, no balance, throttled) are not recorded. It is written in the same transaction as the wallet change. Players only see their own; staff get a read-only list under **Game → Spins**. Page size is `HISTORY_PAGE_SIZE` in `config.py` (default 20). **Nothing is ever deleted**, so production needs a retention policy or partitioning. |
| Wallet money | One `Wallet` per user in PostgreSQL, integer minor units, starts at `0`. Staff top up by editing the balance in the admin. |
| Debit and credit | Each spin runs in one transaction on a row-locked wallet: debit the bet, credit the win. A bet above the balance is rejected before any spin happens, so concurrent spins cannot overspend. |

**Out of scope, on purpose.** In production I'd add:
- a round ID and an idempotency key, so a retried request can't pay twice;
- an audit log of stops, results and every wallet movement;
- self-signup and password reset;
- an RTP / volatility simulation, to check the math against the target before go-live.

## Quality gates

| | Command | Gate |
| --- | --- | --- |
| Backend tests | `docker compose run --rm backend pytest` | 100% statement + **branch** coverage, all through the HTTP API (`APIClient`). RNG is patched to force reel stops, so every expected payout can be checked by hand. |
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
