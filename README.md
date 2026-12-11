# Project name

[![CI](https://github.com/nikhilshaileshshinde/repo-template/actions/workflows/ci.yml/badge.svg)](https://github.com/nikhilshaileshshinde/repo-template/actions/workflows/ci.yml)

> One-line pitch: what it does and for whom.

<!-- After "Use this template": replace "repo-template" in the badge URLs above with the new repo name. -->

## Demo

<!-- GIF or screenshot, live link, demo logins or sample PR link. -->

## Features

- Feature 1
- Feature 2
- Feature 3

## Architecture

<!-- Mermaid diagram, then 3 to 5 design decisions with trade-offs. -->

```mermaid
flowchart LR
  Client --> API --> Database
```

**Design decisions**

1. Decision: why, and what it trades off.

## Tech stack

- TypeScript (strict), Node.js
- ESLint, Vitest
- GitHub Actions

## Run locally

```bash
cp .env.example .env
npm install
npm test
```

## Testing

```bash
npm run lint
npm run typecheck
npm test
```

What is covered: <!-- unit, API, component, e2e -->

## Results

<!-- Numbers: latency, load test, eval scores, Lighthouse. -->

## Limitations and next steps

- Honest list of what does not work yet and what you would do next.

## License

MIT
