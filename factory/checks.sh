#!/usr/bin/env bash
# The repo's checks. Exit 0 only when the branch is fit to review.
# Runs with the job's worktree as the working directory. Non-interactive, rewrites nothing.
set -euo pipefail

npm ci --no-audit --no-fund
npm run -w @domivka/api prisma:generate
npm run typecheck
npm run build
