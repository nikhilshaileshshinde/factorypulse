# FactoryPulse

[![CI](https://github.com/nikhilshaileshshinde/factorypulse/actions/workflows/ci.yml/badge.svg)](https://github.com/nikhilshaileshshinde/factorypulse/actions/workflows/ci.yml)

> Full stack production monitoring for a (synthetic) factory: live machine telemetry, OEE per shift, anomaly alerts with role-based acknowledgement, and an MCP server so Claude can answer questions about the plant.

## Demo

<!-- GIF or screenshot, live link, demo logins or sample PR link. -->

## Features

- Live machine cards for 8 machines on 2 lines (state, speed, output, reject %, 60-second speed sparkline), filterable by line
- Status timeline: what each machine did over the last 60 minutes
- Live data over a WebSocket with one room per line; the dashboard reconnects by itself and backfills what it missed
- Seeded, deterministic machine simulator on the server, writing 8 readings a second to PostgreSQL
- REST API with OpenAPI docs
- Login with three roles enforced in the API: 15-minute access token in memory, rotating refresh token in an httpOnly cookie
- OEE per shift, line and machine (availability, performance, quality), computed in SQL, with a trend chart; downtime list
- Anomaly alerts for unusual speed and too many rejects, pushed live; supervisors acknowledge them, operators log the reason of a stop, and an audit log records who did what
- "Plant a spike" button: make a machine misbehave and watch the alert arrive
- MCP server with four read-only tools, so Claude can answer questions such as "Which machine had the worst OEE last night, and why?"

## Architecture

<!-- Mermaid diagram, then 3 to 5 design decisions with trade-offs. -->

```mermaid
flowchart LR
  Client --> API --> Database
```

**Design decisions**

1. Decision: why, and what it trades off.

## Tech stack

- React 19, TypeScript (strict), Vite, Zustand (client state), TanStack Query (server state), React Router, Recharts, Tailwind CSS v4
- Node.js, npm workspaces (`apps/web`, `apps/api`, `apps/mcp`, `packages/shared`, `packages/queries`)
- Fastify 5 with Zod schemas shared between API and web; OpenAPI docs generated from them
- PostgreSQL 17 (Docker Compose for local development), Prisma 7 (schema, migrations, seed)
- argon2id password hashing from Node's built-in `crypto`
- MCP TypeScript SDK (stdio transport)
- ESLint, Vitest, Playwright, GitHub Actions

## Run locally

Needs Node 26 (`.nvmrc`) and Docker Desktop. Run every command from the repo root.

```bash
npm install                                  # also generates the Prisma client
cp apps/api/.env.example apps/api/.env       # then set DATABASE_URL and JWT_SECRET (below)
npm run db:up                                # PostgreSQL 17 in Docker on localhost:5432
npm run db:migrate                           # create the tables
npm run db:seed                              # 1 plant, 2 lines, 8 machines, 3 shifts, 3 demo users
npm run db:seed:history                      # optional: 24 hours of past telemetry for the reports
npm run dev:api                              # http://localhost:3000, API docs at /docs
npm run dev:web                              # http://localhost:5173 (second terminal)
```

For the local Docker database, `DATABASE_URL` is
`postgresql://fp:fp_local_only@localhost:5432/factorypulse` (the throwaway credentials in `compose.yaml`). Generate a `JWT_SECRET` with the command in `.env.example`.

Other commands: `npm run db:studio` (browse the data in Prisma Studio), `npm run db:down` (stop the database; data is kept).

Demo logins (synthetic data, password `factorypulse-demo`):

| Role | Email | Sees |
| --- | --- | --- |
| Admin | `admin@factorypulse.test` | All lines, all actions |
| Supervisor | `supervisor@factorypulse.test` | All lines, acknowledges alerts |
| Operator | `operator@factorypulse.test` | Line 1 only |

## Ask Claude about the plant (MCP)

```bash
npm run mcp:setup    # creates a read-only database role and writes apps/mcp/.env
```

Then open the repo in Claude Code: it finds the server in `.mcp.json` and asks once for your approval. Try:

1. Which machine had the worst OEE on the last night shift, and why?
2. How much downtime did Line 2 have in the last 24 hours, by reason?
3. Which alerts have been open for more than an hour?

| Tool | Answers |
| --- | --- |
| `list_machines` | Machines, their line and most recent state |
| `get_oee` | OEE of a shift, in total and per machine, worst first |
| `get_downtime` | Stops and minutes by reason, machine or line (at most 7 days) |
| `list_alerts` | Alerts by status and age (at most 31 days, 100 rows) |

It cannot change anything: it connects with its own database role that has `SELECT` on six tables and no access to users, tokens or the audit log. It refuses to start with a more powerful user.

## Testing

```bash
npm run lint
npm run typecheck
npm test          # the API tests need PostgreSQL: run `npm run db:up` first
npm run test:e2e  # a real browser against the built app (Edge on Windows)
```

The API tests use a real database (`factorypulse_test`, created automatically next to the development one), never mocks.

The end-to-end tests use a third database (`factorypulse_e2e_test`) and their own ports, so the dev servers can stay up. CI runs everything on every pull request.

| Level | Tests | Covers |
| --- | --- | --- |
| Unit and component (Vitest, Testing Library) | 40 | Simulator, store, WebSocket client with reconnect and backfill, token refresh, OEE tiles, alert row |
| API on real PostgreSQL (Vitest, Fastify `inject`) | 75 | Login, token rotation and reuse, roles and line scope, OEE against hand-computed numbers, live messages, anomaly detector, alerts, audit log |
| MCP server on real PostgreSQL (Vitest, in-memory client) | 22 | The three questions above, input limits, and that the role can neither write nor read users |
| End to end (Playwright) | 3 | A supervisor watches live data and acknowledges an alert; an operator is limited to one line; session survives a reload |

## Results

<!-- Numbers: latency, load test, eval scores, Lighthouse. -->

## Limitations and next steps

- Honest list of what does not work yet and what you would do next.

## License

MIT
