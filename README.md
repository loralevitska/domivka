# Domivka

A household inventory tracker: what you have at home and where it is.

Search for an item and see its location path (room / furniture / box), track quantities,
get low-stock alerts and keep a shopping list. One account can manage several households
and share them with other people. The interface is available in Ukrainian and English.

## Stack

| Layer | Technologies |
|---|---|
| Frontend (`apps/web`) | Next.js 15 (App Router), React 19, TanStack Query, Tailwind |
| Backend (`apps/api`) | NestJS 11, Prisma 6, Zod |
| Database | PostgreSQL 16 in Docker |

The repo is an npm workspaces monorepo; one install covers both apps.

## Running locally

Requirements: Node.js 20.11+ and a running Docker.

```bash
# 1. Install dependencies and generate the Prisma client
npm run setup

# 2. Create env files (the defaults work for local development)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# 3. Start PostgreSQL (port 5433)
npm run db:up

# 4. Create tables, extra indexes and demo data
npm run -w @domivka/api db:setup

# 5. Start the API and the web app
npm run dev
```

- Web: http://localhost:3000
- API: http://localhost:4000 (readiness check: http://localhost:4000/health/ready)

Demo login: `lora@domivka.local` / `domivka123` (a second account: `partner@domivka.local` / `domivka123`).

## Photo storage in production

Production must use `STORAGE_DRIVER=s3` with an S3-compatible bucket (for example Cloudflare R2).
Render's disk is ephemeral: with the default `local` driver, uploaded photos are lost on every
restart or redeploy while `photoPath` stays in the database, which leaves broken images.

Set these env vars on the API:

| Variable | What it is |
|---|---|
| `STORAGE_DRIVER` | `s3` in production (`local` is for development only) |
| `S3_ENDPOINT` | The bucket's S3 API endpoint, e.g. `https://<account-id>.r2.cloudflarestorage.com` |
| `S3_REGION` | Bucket region; `auto` for R2 (the default) |
| `S3_BUCKET` | Bucket name |
| `S3_ACCESS_KEY_ID` | Access key ID of an API token with write access to the bucket |
| `S3_SECRET_ACCESS_KEY` | Secret access key of that token |
| `PUBLIC_UPLOADS_BASE` | The bucket's public URL, e.g. `https://pub-xxx.r2.dev` |

`PUBLIC_UPLOADS_BASE` must be the bucket's public URL, not `/uploads`: photo URLs are built as
`<PUBLIC_UPLOADS_BASE>/<key>`, and `/uploads` is served only by the `local` driver.

Each photo is stored as two objects, `photos/<id>.webp` (full size) and `photos/<id>_thumb.webp`
(thumbnail). This is intended: only the full-size path is saved in the database, and the
thumbnail URL is derived from it.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the API and the web app together |
| `npm run dev:api` / `npm run dev:web` | Start only one of them |
| `npm run db:up` / `npm run db:down` | Start / stop the database (data is kept) |
| `npm run db:reset` | Recreate the database container and wipe its data |
| `npm run migrate` | Create and apply a Prisma migration |
| `npm run seed` | Load demo data |
| `npm run studio` | Open Prisma Studio |
| `npm run typecheck` | Type-check both apps |
| `npm run build` | Production build of both apps |
| `npm run db:dump` | Dump the database to `backups/` |
| `npm run db:restore -- <file>` | Restore the database from a dump |
