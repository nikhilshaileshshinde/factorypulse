# FactoryPulse

[![CI](https://github.com/nikhilshaileshshinde/factorypulse/actions/workflows/ci.yml/badge.svg)](https://github.com/nikhilshaileshshinde/factorypulse/actions/workflows/ci.yml)

> Full stack production monitoring for a (synthetic) factory: live machine telemetry, OEE per shift, anomaly alerts with role-based acknowledgement, and an MCP server so Claude can answer questions about the plant.

![Log in, watch the machines live, plant a spike, acknowledge the alert](docs/demo.gif)

Demo logins (password `factorypulse-demo`; the login page fills them in for you):

| Role | Email | Sees |
| --- | --- | --- |
| Admin | `admin@factorypulse.test` | All lines, all actions, audit log |
| Supervisor | `supervisor@factorypulse.test` | All lines, acknowledges alerts |
| Operator | `operator@factorypulse.test` | Line 1 only |

All plant, line and machine names are made up, and all data is simulated.

## Run locally

Needs Node 26 (`.nvmrc`) and Docker Desktop.

```bash
npm install && npm run setup    # database, tables, demo users, 24 hours of history, read-only MCP role
npm run dev                     # http://localhost:5173, API docs at http://localhost:3000/docs
```

## Features

- Live cards for 8 machines on 2 lines, with a 60-second speed sparkline and a 60-minute status timeline
- Live data over a WebSocket; the dashboard reconnects by itself and backfills what it missed
- OEE per shift, line and machine (availability, performance, quality) with a trend chart, computed in SQL
- Anomaly alerts for unusual speed and too many rejects; supervisors acknowledge them
- "Plant a spike": make a machine misbehave and watch the alert arrive
- Downtime list where operators log the reason of a stop, and an audit log of who did what
- Three roles, enforced in the API
- An MCP server with four read-only tools

![OEE of a night shift](docs/oee.png)

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    Web["React app<br/>Zustand + TanStack Query"]
  end
  subgraph API["Fastify API"]
    Sim["Simulator<br/>1 reading/s per machine"] --> Ingest
    Ingest --> Detector["Anomaly detector"]
    Ingest --> Hub["Live hub<br/>one room per line"]
    Detector --> Hub
    Routes["REST routes<br/>auth, roles, Zod"]
  end
  Claude["Claude<br/>(MCP client)"] -- stdio --> MCP["MCP server<br/>4 read-only tools"]
  Web -- "REST /api" --> Routes
  Hub -- WebSocket --> Web
  Ingest --> DB[(PostgreSQL)]
  Detector --> DB
  Routes --> DB
  MCP -- "role with SELECT only" --> DB
```

| Folder | What it is |
| --- | --- |
| `apps/web` | React dashboard |
| `apps/api` | Fastify API, simulator, Prisma schema and migrations |
| `apps/mcp` | MCP server |
| `apps/e2e` | Browser tests |
| `packages/shared` | Types, Zod schemas and the simulator, used by web and API |
| `packages/queries` | OEE and shift SQL, used by API and MCP server |

### Data model

```mermaid
erDiagram
  plants ||--o{ lines : has
  lines ||--o{ machines : has
  lines |o--o{ users : "operators belong to one"
  machines ||--o{ telemetry : "one row a second"
  machines ||--o{ downtime_events : stops
  machines ||--o{ alerts : raises
  users ||--o{ refresh_tokens : "hashed, rotating"
  users ||--o{ audit_log : acts
  users |o--o{ alerts : acknowledges
```

`shifts` stands alone: shift times are wall-clock times that apply to every date.

### Design decisions

1. **WebSocket instead of polling.** Every machine changes every second, so polling would mostly repeat itself. A client subscribes to lines, reconnects with growing delays, and fetches the gap over REST. The cost: connections are state, so several API servers would need a shared message bus.
2. **OEE in raw SQL.** Window functions over hundreds of thousands of readings do not fit an ORM. The time range is passed as parameters so that PostgreSQL uses the `(machine_id, ts)` index ([measurements](docs/oee-query-plan.md)). The cost: SQL has to be tested against a real database, which the tests do.
3. **Short access token in memory, rotating refresh token in a cookie.** Scripts can read neither the cookie nor a stored token. Using a refresh token twice means someone copied it, so the whole login is revoked. The first 10 seconds are an exception, because a page reload can lose the answer with the new token.
4. **One open alert per machine and kind, enforced by the database.** A partial unique index holds even if two processes write at once.
5. **The MCP server has its own database role.** Safety does not depend on what a model asks for: the role can only `SELECT`, and only from six tables.
6. **Reports are cached in memory.** A finished shift does not change, so it is computed once per 10 minutes. The cost: a correction of old data shows up late.

### What would change for 10,000 machines

That is 10,000 readings a second. A queue between ingest and database, batched `COPY` instead of inserts, telemetry partitioned by day (dropping a partition is cheaper than deleting rows), minute roll-ups for the reports, and several WebSocket servers behind Redis pub/sub.

## Ask Claude about the plant (MCP)

`npm run setup` has already created the database role. Open the repo in Claude Code: it finds the server in `.mcp.json` and asks once for your approval. Try:

1. Which machine had the worst OEE on the last night shift, and why?
2. How much downtime did Line 2 have in the last 24 hours, by reason?
3. Which alerts have been open for more than an hour?

| Tool | Answers |
| --- | --- |
| `list_machines` | Machines, their line and most recent state |
| `get_oee` | OEE of a shift, in total and per machine, worst first |
| `get_downtime` | Stops and minutes by reason, machine or line (at most 7 days) |
| `list_alerts` | Alerts by status and age (at most 31 days, 100 rows) |

It cannot change anything, cannot see users, tokens or the audit log, and refuses to start with a more powerful database user.

## Testing

```bash
npm run lint && npm run typecheck
npm test            # needs the database: npm run db:up
npm run test:e2e    # a real browser against the built app (Edge on Windows)
```

| Level | Tests | Covers |
| --- | --- | --- |
| Unit and component (Vitest, Testing Library) | 42 | Simulator, store, WebSocket client with reconnect and backfill, token refresh, OEE tiles, alert row |
| API on real PostgreSQL (Vitest, Fastify `inject`) | 88 | Login, token rotation and reuse, roles and line scope, OEE against hand-computed numbers, live messages, anomaly detector, alerts, audit log, retention |
| MCP server on real PostgreSQL (Vitest) | 22 | The three questions above, input limits, and that the role can neither write nor read users |
| End to end (Playwright) | 3 | A supervisor watches live data and acknowledges an alert; an operator is limited to one line; a session survives a reload |

The tests use their own databases (names ending in `_test`), never the development one. CI runs everything on every pull request.

## Results

Measured with `npm run load -w apps/api` on a laptop (8 CPUs, PostgreSQL in Docker), 24 hours of telemetry (691,200 rows), API and load generator on the same computer:

| What | Result |
| --- | --- |
| `GET /kpi/oee`, 10 requests at a time | p50 12 ms, **p95 24 ms** |
| The same before the cache was added | p50 1,186 ms, p95 1,885 ms |
| One uncached report | p50 274 ms |
| WebSocket, 200 clients on both lines | 400 messages/s, p95 22 ms from reading to client |

## Deployment

The web app is static (Vercel), the API runs as a container (Render), the database is any PostgreSQL 17 (for example Neon).

1. **Database:** create it and copy the connection string (the direct one, not a pooled one: migrations need it).
2. **API:** in Render choose New > Blueprint and select this repository. `render.yaml` describes everything; paste the connection string when asked for `DATABASE_URL`. `JWT_SECRET` is generated.
3. **Web:** put the API's host name into `vercel.json`, import the repository in Vercel, and set `VITE_WS_URL` to `wss://<api-host>/ws`.
4. **Check the login limit:** log in from two networks and compare `remoteAddress` in Render's log. If it is the same, visitors share the limit of 30 logins a minute (`LOGIN_RATE_LIMIT` in `render.yaml`).

> **The hosted demo resets itself.** Every start of the container (`start:hosted`) deletes all telemetry, stops and alerts and generates 24 fresh hours. Never point it at a database whose data you want to keep.

During a deploy, the old and the new API can run side by side. Only one of them may simulate: the new one asks the old one to stop and waits for it (`apps/api/src/simulator/writer.ts`). The old one keeps answering, but its live data pauses until the new one is ready. If the new one fails to start, restart the service.

Telemetry takes about 100 MB a day. `TELEMETRY_RETENTION_HOURS` (48 in `render.yaml`) deletes older readings every hour, and audit entries after 30 days, so a free 500 MB database is enough for normal use.

## Limitations and next steps

- One API process: the live hub, the cache and the simulator live in its memory.
- On a free host the API sleeps when nobody visits. The first visit then has to wait for it to start and to generate its history.
- Machines, lines, shifts and users come from the seed; there are no admin screens to edit them.
- About one reject alert per machine and day is bad luck rather than a real problem. That is the price of noticing real ones within half a minute.
- `npm audit` reports advisories in packages that the Prisma command line tool depends on. The API itself does not load them; the fix is a major upgrade of Prisma.

## Tech stack

React 19, TypeScript (strict), Vite, Zustand, TanStack Query, React Router, Recharts, Tailwind CSS v4 · Node.js 26, Fastify 5, Zod, OpenAPI · PostgreSQL 17, Prisma 7 · MCP TypeScript SDK · Vitest, Playwright, ESLint, GitHub Actions, Docker

## License

MIT
