# CLAUDE.md

## What this project is

FactoryPulse: full stack production monitoring for a synthetic factory. Machines stream telemetry; the app shows live status and OEE per shift, raises alerts on anomalies, and lets supervisors acknowledge them. Three roles (operator, supervisor, admin). An MCP server lets Claude answer questions about the plant. All plant, line and machine names are synthetic.

## Project structure

npm workspaces monorepo:

- `apps/web/`: React + TypeScript + Vite dashboard
  - `src/sim/`: pure, seeded machine simulator (`simulator.ts`, `random.ts`, `types.ts`) and the Web Worker that runs it. Moves to `packages/shared` on 12 Dec.
  - `src/store/machines.ts`: Zustand store (`latest`, capped `history`, one `applyBatch` per tick)
  - `src/components/`: `MachineGrid` (line filter), `MachineCard` (per-machine selector + `memo`), `StatusTimeline`, `Sparkline`, `StatusBadge`
  - `src/timeline/toSegments.ts`: run-length encoding of history into state segments
- `apps/api/` (from 12 Dec): Fastify API, Prisma, PostgreSQL
- `apps/mcp/` (18 Dec): read-only MCP server
- `packages/shared/` (from 12 Dec): types and simulator shared by web and API
- `.github/workflows/ci.yml`: lint, type check, tests and build on every push to main and every PR

## Commands

- Node version: see `.nvmrc` (`nvm use`)
- Install: `npm install`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Test: `npm test` (watch mode: `npm run test:watch -w apps/web`)
- Run the web app: `npm run dev:web`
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
