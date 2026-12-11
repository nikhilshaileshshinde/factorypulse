# CLAUDE.md

## What this project is

<!-- Replace: one paragraph on what the project does and for whom. -->
Starter template. Every new project is created from this repo with "Use this template".

## After "Use this template" (delete this section once done)

- [ ] Rename `name` and `description` in `package.json`
- [ ] Replace `repo-template` in the CI badge URLs in `README.md`
- [ ] Rewrite "What this project is" and "Project structure" below
- [ ] Delete `src/sum.ts` and `src/sum.test.ts` once real code and tests exist
- [ ] Python project: swap ESLint + Vitest for ruff + pytest in `ci.yml`, and update the commands below

## Project structure

<!-- Replace with the real layout, e.g. apps/web, apps/api, packages/shared. -->
- `src/`: source code, with tests next to it
- `.github/workflows/ci.yml`: lint, type check and tests on every push to main and every PR

## Commands

- Node version: see `.nvmrc` (`nvm use`)
- Install: `npm install`
- Lint: `npm run lint`
- Type check: `npm run typecheck`
- Test: `npm test` (watch mode: `npm run test:watch`)

Run lint, typecheck and tests before saying a change is done.

## Coding conventions

- TypeScript in strict mode. No `any` unless there is a comment explaining why.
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
