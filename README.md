# Krikbuzz Live — Real-Time Cricket Match Centre

A production-oriented, mobile-first real-time cricket platform built with **strict data accuracy**. Every live score, team, player, and delivery originates exclusively from a configured, legitimate cricket data provider — never fabricated, randomly generated, or silently replaced with fictional demo data.

## Key Principles

- **Zero Fabricated Data:** If no cricket provider API key is configured, live matches explicitly show `UNAVAILABLE` and `"No live matches currently available."`.
- **Single Source of Truth:** All provider fetches go through the backend adapter and centralized ingestion worker → PostgreSQL → Redis Pub/Sub → WebSocket Hub & REST API.
- **LIVE vs. REPLAY Separation:**
  - `LIVE` mode consumes real provider data only and **can never be altered** by replay/simulation controls.
  - `REPLAY` mode replays verified historical match records (e.g. Cricsheet JSON files) strictly labeled `DEMO REPLAY`.
- **Strict Anti-Hallucination AI:** `Ask the Match` calculates statistics deterministically from PostgreSQL, blocks prompt injection attempts, validates every numeric claim against retrieved facts, and returns `"I cannot verify this information from the available match data."` whenever a fact cannot be proven.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS, TanStack Query, Zustand, native WebSocket |
| Backend | Node.js 22, Express, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `ws`, Pino structured logging |
| Shared Contracts | `@krikbuzz/shared-types` workspace package |
| Database & Cache | PostgreSQL 16, Prisma ORM, Redis 7 (caching + Pub/Sub + distributed ingestion locks) |
| AI Integration | Provider-independent LLM client supporting Gemini, OpenAI, Groq, or OpenAI-compatible APIs |
| Testing | Vitest, Supertest |

## Architecture

```text
Cricket Data Provider (Sportmonks v2 / CricketData.org v1)
        │
        ▼
Provider Adapter (Zod validation, retries, timeouts, circuit breaker)
        │
        ▼
Central Ingestion Worker (deduplication, reconciliation, freshness tracking)
        │
        ├──► PostgreSQL (single source of truth)
        ├──► Redis (cache, locks, Pub/Sub for multi-instance WS fan-out)
        ├──► WebSocket Hub (/ws?matchId=<id>&since=<seq>)
        ├──► REST API (/api/* + /api/openapi.json)
        └──► AI Services (Ask the Match, Moderation, Async Commentary)
```

## Cricket Data Provider Evaluation

| Feature | Sportmonks Cricket API v2.0 (Default) | CricketData.org / CricAPI v1 | Sportradar Cricket API v2 |
|---|---|---|---|
| Base URL | `https://cricket.sportmonks.com/api/v2.0` | `https://api.cricapi.com/v1` | Enterprise quote-based |
| Live Matches | Yes (`/livescores`) | Yes (`/currentMatches`) | Yes |
| Ball-by-Ball | Yes (`?include=balls` on all standard plans) | Fantasy add-on only (standard adapter returns `[]`) | Yes |
| Scorecards | Yes (`?include=scoreboards,batting,bowling`) | Yes (`/match_scorecard`) | Yes |
| Rate Limits | 2,000 req/hr per endpoint (`x-ratelimit-remaining`) | Daily quota (Free: 100/day, paid tiers higher) | Contract-defined |
| Auth | `api_token` query param | `apikey` query param | API key |
| Pricing | Major ~€29/mo, World ~€75/mo, Enterprise ~€125/mo (14-day trial) | Free tier + $5.99–$64.99/mo | Custom commercial quote |

> **Cricbuzz Notice:** Cricbuzz does not provide a public developer API. This project does **not** scrape Cricbuzz or bypass any access controls.

## Repository Structure

```text
├── apps/
│   ├── api/                 # Express REST API, WebSocket hub, providers, workers, tests
│   └── web/                 # Next.js mobile-first frontend
├── packages/
│   └── shared-types/        # Shared Zod schemas & TypeScript DTOs
├── prisma/
│   ├── schema.prisma        # Normalized PostgreSQL schema
│   └── migrations/          # SQL migrations
├── docker-compose.yml       # PostgreSQL, Redis, API, Worker, Web
├── .env.example
└── package.json
```

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Key variables in `.env`:
- `DATABASE_URL` — PostgreSQL connection string
- `REDIS_URL` — Redis connection string
- `JWT_SECRET` — Strong random secret (min 32 chars in production)
- `CRICKET_PROVIDER` — `sportmonks`, `cricketdata`, or `none`
- `CRICKET_PROVIDER_API_KEY` — Your real provider API key
- `AI_PROVIDER` — `gemini`, `openai`, `groq`, or `none`
- `AI_API_KEY` — Optional LLM API key (deterministic Ask the Match & moderation work even without it)
- `MATCH_SYNC_INTERVAL_SECONDS` — Default `20`
- `DATA_DELAYED_THRESHOLD_SECONDS` — Default `60`
- `DATA_STALE_THRESHOLD_SECONDS` — Default `180`

### 3. Start PostgreSQL & Redis (Docker)
```bash
docker compose up -d postgres redis
```

### 4. Generate Prisma Client & Apply Migrations
```bash
npm run prisma:generate
npm run prisma:migrate:deploy
```

### 5. Run Backend, Workers & Frontend
```bash
# Development (starts API + Next.js web app)
npm run dev

# Or run the dedicated ingestion worker separately
npm run worker:ingestion
```
- Web App: `http://localhost:3000`
- REST API: `http://localhost:4000/api`
- OpenAPI Spec: `http://localhost:4000/api/openapi.json`
- WebSocket: `ws://localhost:4000/ws?matchId=<id>&since=<seq>`

### 6. Load a Verified Historical Replay Match (Optional)
Download an official historical match JSON file (e.g., from Cricsheet) and import it strictly as `REPLAY`:
```bash
npx tsx apps/api/src/scripts/importReplayMatch.ts ./path/to/match.json
```
Promote a user to `ADMIN` directly in PostgreSQL to control `POST /api/matches/:id/simulate` (`start`, `pause`, `step`, `reset`). Replay controls return `403 FORBIDDEN` for non-admins and for `LIVE` matches.

## API Summary

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Service & provider health |
| `GET` | `/api/openapi.json` | Public | OpenAPI 3.0.3 specification |
| `GET` | `/api/provider/status` | Public | Provider capabilities & thresholds |
| `POST` | `/api/auth/signup` | Public | Register `FAN` account |
| `POST` | `/api/auth/login` | Public | Authenticate and receive JWT |
| `GET` | `/api/matches` | Public | List matches (`status`, `mode`, `format` filters) |
| `GET` | `/api/matches/:id` | Public | Match details, active players, freshness metadata |
| `GET` | `/api/matches/:id/scorecard` | Public | Batting, bowling, extras, fall of wickets |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Deliveries strictly greater than `since` |
| `POST` | `/api/matches/:id/predictions` | Bearer | Submit over-runs bucket (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked prediction points |
| `GET` | `/api/matches/:id/chat` | Public | Paginated approved fan chat |
| `POST` | `/api/matches/:id/chat` | Bearer | Moderated fan chat (5 msg / 10s, HTTP 422 if rejected) |
| `POST` | `/api/matches/:id/ask` | Public | Grounded Ask the Match assistant |
| `POST` | `/api/matches/:id/simulate` | ADMIN | Replay mode control only |

## WebSocket Reconnection Protocol

1. Connect to `ws://localhost:4000/ws?matchId=<id>&since=<lastSeq>`.
2. Server subscribes to Redis Pub/Sub and temporarily buffers live events.
3. Server queries PostgreSQL for persisted deliveries where `seq > lastSeq` and sends them in ascending order.
4. Server flushes buffered live events in ascending order, deduplicating already-sent sequence numbers.
5. Client ignores any `seq` already processed and updates `lastSeq`.
6. Provider corrections update the existing record and emit `ball_correction` (never a duplicate delivery).

## Running Tests & Builds

```bash
npm run test
npm run typecheck
npm run build
```

## Render Deployment

Deploy the API and web app as separate Render Node web services. The API uses a
Render Postgres database and Render Key Value instance; do not use the
localhost URLs from `.env.example` in production.

**API service**

- Build Command: `npm run render-build-api`
- Pre-Deploy Command: `npm run render:predeploy`
- Start Command: `npm run start:api`
- Health Check Path: `/api/health`
- Listens on Render's `PORT` (defaults to `4000`) at `0.0.0.0`.

**Web service**

- Build Command: `npm run render-build-web`
- Start Command: `npm run start:web`
- Health Check Path: `/`
- Next.js binds to `0.0.0.0` and uses Render's `PORT` (local default `3000`).

The build commands include dev dependencies because the workspace builds need
TypeScript, Prisma CLI, Tailwind CSS, PostCSS, and Autoprefixer. Keep these as
build-time `devDependencies`; don't omit them during Render's install step.
The Render build script names use only characters accepted by Render's Build
Command field and run each install/build step sequentially.

The root `build` command compiles the shared package, API, and web app; it does
not connect to PostgreSQL.

Set these environment variables in the Render Dashboard:

- API: `NODE_ENV=production`, `DATABASE_URL` (Render Postgres internal URL),
  `REDIS_URL` (Render Key Value URL), `JWT_SECRET` (random secret of at least
  32 characters), and `WEB_APP_URL` (the web service's public HTTPS URL).
- Web: `NODE_ENV=production`, `NEXT_PUBLIC_API_BASE_URL` (API public URL ending
  in `/api`), and `NEXT_PUBLIC_WS_URL` (API public URL with `wss://` and ending
  in `/ws`).
- Optional API integrations: `CRICKET_PROVIDER` and
  `CRICKET_PROVIDER_API_KEY`; `AI_PROVIDER` and `AI_API_KEY`.
- Do not set `PORT`; Render provides it.

The Pre-Deploy Command runs migrations after the build with the API service's
environment. It first rejects missing or loopback `DATABASE_URL` values.
Render makes Pre-Deploy Commands available for paid web services. If the
service plan does not support it, use
`npm run render:predeploy && npm run start:api` as the Start Command instead.
Keep migrations out of the Build Command because the build does not need a
live database.

Render Dashboard Build/Pre-Deploy/Start commands are not changed by a Git push
unless the service is managed by a Blueprint. For an existing Dashboard-created
service, update the commands in **Settings** and redeploy.

## Vercel API Build

The `apps/api/vercel.json` configures the API as an Express project. Set the
Vercel Root Directory to `apps/api` so Vercel discovers `src/index.ts` and so
the `--prefix=../..` install path resolves to the repository root workspace.
Use the Express preset and leave Output Directory unset; the app deploys as a
Vercel Function, not a static `public/` directory. The build generates the
shared package and Prisma client, then compiles the API without running
database migrations.

The Vercel function adapter serves the REST API. Vercel Functions do not
provide the persistent WebSocket server or long-running ingestion workers
started by `src/server.ts`; use the Render API service for those features.

## Full Docker Compose Deployment

```bash
cp .env.example .env
docker compose up --build -d
```

## Troubleshooting

- **"No live matches currently available."** — Check `GET /api/provider/status` to confirm `configured: true`, verify `CRICKET_PROVIDER_API_KEY`, and check provider sync logs in the `ProviderSyncLog` table.
- **Stale / Delayed Badge** — Indicates upstream data age or sync error exceeded `DATA_DELAYED_THRESHOLD_SECONDS` / `DATA_STALE_THRESHOLD_SECONDS`. The last verified score is preserved and never replaced with fake data.
