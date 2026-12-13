# CLAUDE.md

## What this project is

FactoryPulse: full stack production monitoring for a synthetic factory. Machines stream telemetry; the app shows live status and OEE per shift, raises alerts on anomalies, and lets supervisors acknowledge them. Three roles (operator, supervisor, admin). An MCP server lets Claude answer questions about the plant. All plant, line and machine names are synthetic.

## Project structure

npm workspaces monorepo:

- `apps/web/`: React + TypeScript + Vite dashboard
  - `src/sim/simulator.worker.ts`: Web Worker that runs the shared simulator off the main thread
  - `src/store/machines.ts`: Zustand store (`latest`, capped `history`, one `applyBatch` per tick)
  - `src/components/`: `MachineGrid` (line filter), `MachineCard` (per-machine selector + `memo`), `StatusTimeline`, `Sparkline`, `StatusBadge`
  - `src/timeline/toSegments.ts`: run-length encoding of history into state segments
- `apps/api/`: Node API (placeholder `src/index.ts` until Fastify lands). Runs `.ts` directly with Node type stripping, so relative imports use `.ts` extensions and only erasable syntax (no `enum`, no `namespace`)
  - `prisma/schema.prisma`: data model (snake_case tables via `@@map`), `prisma/migrations/`: SQL migrations, `prisma/seed.ts`: idempotent seed (upserts)
  - `prisma.config.ts`: Prisma 7 config (schema path, seed command, `DATABASE_URL`; loads `apps/api/.env` with Node's `process.loadEnvFile`)
  - `src/db.ts`: `createPrismaClient()` with the `@prisma/adapter-pg` driver adapter
  - `src/generated/prisma/`: generated Prisma client (gitignored; regenerated on `npm install` and by `npm run db:generate -w apps/api`)
  - `src/seed/seedData.ts`: pure seed data (machines come from the shared `createMachines()`, so IDs match the simulator)
- `apps/mcp/` (18 Dec): read-only MCP server
- `packages/shared/` (`@factorypulse/shared`): types and the pure, seeded simulator (`types.ts`, `random.ts`, `simulator.ts`), shared by web and API. Exports TypeScript source directly (no build step)
- `compose.yaml`: local PostgreSQL 17 for development
- `.github/workflows/ci.yml`: lint, type check, tests and build on every push to main and every PR

## Commands

- Node version: see `.nvmrc` (`nvm use`)
- Install: `npm install`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Test: `npm test` (watch mode: `npm run test:watch -w apps/web`; one package: `npm test -w packages/shared`)
- Run the web app: `npm run dev:web`
- Run the API: `npm run dev:api`
- Local database (needs Docker): `npm run db:up` / `npm run db:down`
- Database schema: `npm run db:migrate` (Prisma `migrate dev`; add `-- --name <change>` for a new migration), `npm run db:seed`, `npm run db:studio`. Prisma 7's `migrate dev` does not run generate or seed by itself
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
