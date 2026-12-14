#!/usr/bin/env bash
# Usage: npm run db:restore -- <dump-file>
set -euo pipefail

cd "$(dirname "$0")/.."

DUMP_FILE="${1:-}"
if [[ -z "$DUMP_FILE" ]]; then
  echo "❌ Вкажи файл дампу:  npm run db:restore -- backups/domivka-….dump"
  exit 1
fi

if [[ ! -f "$DUMP_FILE" ]]; then
  echo "❌ Файл не знайдено: $DUMP_FILE"
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  # shellcheck disable=SC2046
  export $(grep -E '^DATABASE_URL=' .env | xargs)
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "❌ Немає DATABASE_URL."
  exit 1
fi

SAFE_URL=$(echo "$DATABASE_URL" | sed -E 's#://[^:]+:[^@]+@#://***:***@#')
echo "⚠️  Відновлення в: $SAFE_URL"
echo "⚠️  Наявні таблиці буде ПЕРЕЗАПИСАНО (--clean)."
read -r -p "Продовжити? (введи 'так'): " CONFIRM
if [[ "$CONFIRM" != "так" ]]; then
  echo "Скасовано."
  exit 0
fi

PG_VERSION="${PG_VERSION:-17}"
DUMP_DIR=$(cd "$(dirname "$DUMP_FILE")" && pwd)
DUMP_NAME=$(basename "$DUMP_FILE")

docker run --rm --network=host \
  -v "$DUMP_DIR":/backup \
  "postgres:$PG_VERSION-alpine" \
  pg_restore --clean --if-exists --no-owner --no-acl \
             --dbname="$DATABASE_URL" \
             "/backup/$DUMP_NAME"

echo "✅ Відновлено."
echo ""
echo "Далі не забудь:"
echo "  1. npm run -w @domivka/api prisma:extras   ← часткові індекси й CHECK"
echo "     (вони не завжди переносяться коректно між різними версіями Postgres)"
echo "  2. перевірити, що фото на місці — вони живуть окремо від бази"
