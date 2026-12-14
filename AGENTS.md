# AGENTS.md

Domivka: a household inventory tracker. npm workspaces monorepo:
`apps/web` (Next.js 15, React 19, TanStack Query, Tailwind) and
`apps/api` (NestJS 11, Prisma 6, PostgreSQL 16 in Docker, Zod).

## Language

Everything in code, comments, docs and git (issues, commit messages, PR titles and descriptions) is in English, except proper names. User-facing app content may be Ukrainian. Write code comments only when truly necessary.

## Setup (fresh checkout)

```bash
npm ci
npm run -w @domivka/api prisma:generate
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

A running database is needed only to run the app, not for the checks:
`npm run db:up` (Postgres on port 5433), then `npm run -w @domivka/api db:setup`.

## Dev server on a given port

- API: `cd apps/api && PORT=<api-port> npx nest start`
- Web: `cd apps/web && API_INTERNAL_URL=http://localhost:<api-port> npx next dev -p <port>`

## Validation

Same as `factory/checks.sh`:

```bash
npm ci
npm run -w @domivka/api prisma:generate
npm run typecheck
npm run build
```

There are no automated tests or lint config yet.

## Software factory

`/factory run` builds every open GitHub issue labeled `factory` through
intake → spec → build → gate → review → approve, one PR per issue. State is in
`factory/jobs/` (gitignored); `factory/bin/job` is its only writer. Checks:
`factory/checks.sh`. Dashboard: `cd factory && python3 -m http.server`, then
open http://localhost:8000/dashboard.html.

Each job works in its own git worktree, a full checkout of the repo at
`.worktrees/<job-id>` (gitignored). A tool run from the repo root that doesn't
read `.gitignore` sees those copies too; exclude `.worktrees/` in its config.

In this project the approver always escalates: `main` auto-deploys, so the
owner merges every PR herself.
