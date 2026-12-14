#!/usr/bin/env bash
# Usage: npm run db:dump  (or DATABASE_URL="..." npm run db:dump)
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  # shellcheck disable=SC2046
  export $(grep -E '^DATABASE_URL=' .env | xargs)
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "❌ Немає DATABASE_URL. Задай його в apps/api/.env або в оточенні."
  exit 1
fi

PG_VERSION="${PG_VERSION:-17}"
OUT_DIR="${OUT_DIR:-$(pwd)/../../backups}"
mkdir -p "$OUT_DIR"

STAMP=$(date +%Y-%m-%d-%H%M)
OUT_FILE="$OUT_DIR/domivka-$STAMP.dump"

echo "📦 Знімаю дамп у $OUT_FILE"

# --network=host lets the container reach localhost:5433 on the host.
docker run --rm --network=host \
  -e PGSSLMODE=prefer \
  -v "$OUT_DIR":/backup \
  "postgres:$PG_VERSION-alpine" \
  pg_dump --format=custom --no-owner --no-acl \
          --file="/backup/domivka-$STAMP.dump" \
          "$DATABASE_URL"

SIZE=$(du -h "$OUT_FILE" | cut -f1)
echo "✅ Готово: $OUT_FILE ($SIZE)"
echo ""
echo "Відновити куди завгодно:"
echo "  DATABASE_URL=\"<нова-база>\" npm run db:restore -- $OUT_FILE"
