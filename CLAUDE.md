# CLAUDE.md

## What this project is

FactoryPulse: full stack production monitoring for a synthetic factory. Machines stream telemetry; the app shows live status and OEE per shift, raises alerts on anomalies, and lets supervisors acknowledge them. Three roles (operator, supervisor, admin). An MCP server lets Claude answer questions about the plant. All plant, line and machine names are synthetic.

## Project structure

npm workspaces monorepo:

- `apps/web/`: React + TypeScript + Vite dashboard
  - `src/live/liveClient.ts`: the WebSocket client (auth, subscribe, backoff, backfill; no React); `useLiveConnection.ts` connects it to the stores
  - `src/api/client.ts`: the only HTTP code (`/api` prefix, bearer token, silent refresh on 401); `src/api/queries.ts`: TanStack Query hooks
  - `src/auth/`: in-memory session store and `RequireAuth`; `src/pages/`: one file per route
  - `src/oee/`: tiles and trend chart; series colours are the `--series-N` variables in `index.css`, one per production line
  - `src/alerts/`: `AlertRow` (acknowledge button only for supervisors and admins), `PlantSpike` (demo control)
  - `src/store/machines.ts`: Zustand store (`latest`, capped `history`, one `applyBatch` per tick, `applyBackfill` merges REST history)
  - `src/components/`: `MachineGrid` (line filter), `MachineCard` (per-machine selector + `memo`), `StatusTimeline`, `Sparkline`, `StatusBadge`
  - `src/timeline/toSegments.ts`: run-length encoding of history into state segments
- `apps/api/`: Fastify API. Runs `.ts` directly with Node type stripping, so relative imports use `.ts` extensions and only erasable syntax (no `enum`, no `namespace`, no parameter properties)
  - `src/index.ts`: entry point (config, database, app, simulator); `src/app.ts`: `buildApp()` without listening, for tests; `src/config.ts`: all env vars, validated once
  - `src/routes/`: one file per resource; `src/ingest/`: the only way telemetry is written, also derives downtime events and alerts; `src/simulator/`: 1 Hz server-side runner, `spikes.ts` (spikes planted through the API), `resume.ts` (continue after a restart), `writer.ts` (only one API instance simulates; a new one makes the old one stop)
  - `src/maintenance/retention.ts`: hourly deletion of old telemetry, expired refresh tokens and audit entries older than 30 days; `src/cache.ts`: in-memory cache for the OEE reports (off in tests via `REPORT_CACHE`); `scripts/load.ts`: latency and WebSocket measurements
  - `src/anomaly/detector.ts`: pure detector (rolling z-score for speed, control-chart z-score for rejects). Unusual speeds stay out of its baseline. A partial unique index allows one open alert per machine and kind; Prisma cannot express it, so it lives only in the migration SQL
  - `src/auth/`: `password.ts` (argon2id via `node:crypto`, no native add-on), `refreshTokens.ts` (rotation; reuse after more than 10 seconds revokes the family), `guards.ts` (`authenticate`, `requireRole`, `lineScope`). Routes registered in the secured scope in `app.ts` need a token by default
  - `src/live/`: `hub.ts` (one room per line), `socket.ts` (`/ws`: first message is `auth`, then `subscribe`)
  - `src/test/`: test database set-up and `createHarness()` (real app on real Postgres)
  - `prisma/schema.prisma`: data model (snake_case tables via `@@map`), `prisma/migrations/`: SQL migrations, `prisma/seed.ts`: idempotent seed (upserts)
  - `prisma.config.ts`: Prisma 7 config (schema path, seed command, `DATABASE_URL`; loads `apps/api/.env` with Node's `process.loadEnvFile`)
  - `src/db.ts`: `createPrismaClient()` with the `@prisma/adapter-pg` driver adapter
  - `src/generated/prisma/`: generated Prisma client (gitignored; regenerated on `npm install` and by `npm run db:generate -w apps/api`)
  - `src/seed/seedDatabase.ts`: writes the seed (used by the seed command and the tests); `src/seed/seedData.ts`: pure seed data (machines come from the shared `createMachines()`, so IDs match the simulator)
- `apps/mcp/`: read-only MCP server over stdio, registered in `.mcp.json`
  - `src/server.ts`: the four tools (`createServer()` takes a `Query`, so tests run it in memory); `src/plant.ts`: SQL for machines, downtime and alerts (OEE comes from `packages/queries`)
  - `src/readOnlyRole.ts` / `src/setup.ts`: create the role `factorypulse_mcp` (SELECT on `READABLE_TABLES` only) and write `apps/mcp/.env`; `src/db.ts` refuses a more powerful user
  - Never `console.log` in the server: stdout carries the protocol
- `apps/e2e/`: Playwright tests against the built web app (port 4173), the real API (3100) and the database `factorypulse_e2e_test`; `startApi.ts` prepares it. Uses the installed Edge (Chrome in CI)
- `packages/shared/` (`@factorypulse/shared`): types and the pure, seeded simulator (`types.ts`, `random.ts`, `simulator.ts`) plus the Zod API schemas (`schemas.ts`), shared by web and API. Exports TypeScript source directly (no build step)
- `packages/queries/` (`@factorypulse/queries`): raw SQL for OEE and shift windows as functions over a `Query` callback, so the API (Prisma) and the MCP server (read-only connection) share it. Pass time ranges as parameters or the index is not used (`docs/oee-query-plan.md`)
- `Dockerfile`, `render.yaml` (API) and `vercel.json` (web, rewrites `/api/*` to the API): deployment. The container runs `start:hosted`, which RESETS the telemetry, stops and alerts on every start
- `scripts/setup.ts`, `scripts/dev.ts`: the two commands for a fresh clone
- `compose.yaml`: local PostgreSQL 17 for development
- `.github/workflows/ci.yml`: lint, type check, tests and build on every push to main and every PR

## Commands

- Node version: see `.nvmrc` (`nvm use`)
- Install: `npm install`; first time also `npm run setup` (idempotent)
- Run API and web together: `npm run dev`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Test: `npm test` (watch mode: `npm run test:watch -w apps/web`; one package: `npm test -w packages/shared`)
- End-to-end tests: `npm run test:e2e` (needs the local database)
- MCP server: `npm run mcp:setup` once, then it is started by the MCP client
- Run the web app: `npm run dev:web`
- Run the API: `npm run dev:api`
- API tests need the local database running (`npm run db:up`); they use a separate `factorypulse_test` database
- Local database (needs Docker): `npm run db:up` / `npm run db:down`
- Database schema: `npm run db:migrate` (Prisma `migrate dev`; add `-- --name <change>` for a new migration), `npm run db:seed`, `npm run db:seed:history -- --hours 24 [--reset]` (past telemetry; `--reset` deletes the existing telemetry, stops and alerts), `npm run db:studio`. Prisma 7's `migrate dev` does not run generate or seed by itself
- After editing `schema.prisma`: `npm run db:migrate -- --name <change>` then `npm run db:generate -w apps/api`
- Build: `npm run build`

Run lint, typecheck and tests before saying a change is done.

## Coding conventions

- TypeScript in strict mode. No `any` unless there is a comment explaining why.
- The simulator must stay pure: no `Math.random()` or `Date.now()` inside it. Randomness comes in as a seeded `rand` function.
- Styling: Tailwind CSS v4 utility classes in the components. Write full class names (never build them like `bg-${x}`: Tailwind cannot see those). Machine-state colours live in `components/stateStyles.ts` and as `@theme` tokens in `index.css`.
- Small, pure functions where possible. Keep side effects (I/O, network, randomness, time) at the edges.
- Tests live next to the code: `foo.ts` and `foo.test.ts` in the same folder.
- Clear names over comments. Comment the "why", not the "what".
- One logical change per commit, with a message that says what and why.

## Hard rules

- Never commit secrets. Keys go in `.env` (gitignored). Only placeholder names go in `.env.example`.
- Synthetic data only. Never use employer code, data, screenshots or internal names.
- Explain every change: what changed, why, and how it was tested. I must understand every line before I accept it.
- Do not add dependencies without saying why.
- Do not disable lint rules or skip tests to make CI pass.
- Ask before pushing, installing global tools, or running anything that deletes data.
