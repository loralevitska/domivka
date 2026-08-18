#!/usr/bin/env bash
# ═════════════════════════════════════════════════════════════════════════════
#  БЕКАП БАЗИ
#
#  Використання:
#      npm run db:dump                      # локальна база з apps/api/.env
#      DATABASE_URL="postgres://…" npm run db:dump    # будь-яка інша
#
#  Кладе файл у backups/domivka-РРРР-ММ-ДД-ГГММ.dump
#
#  ── ЧОМУ pg_dump У ДОКЕРІ, А НЕ СИСТЕМНИЙ ────────────────────────────────
#  pg_dump відмовляється працювати, якщо його версія СТАРША за версію
#  сервера: "server version 17.x; pg_dump version 15.x". На маку зазвичай
#  стоїть та версія, що прийшла з якимось іншим пакетом, а Neon уже на 17.
#  Запуск у контейнері з потрібною версією прибирає цю проблему назавжди
#  і не залежить від того, що встановлено на компʼютері.
#
#  ── ЧОМУ ФОРМАТ -Fc (custom) ──────────────────────────────────────────────
#   • стиснений (у рази менший за простий SQL);
#   • дозволяє відновлювати вибірково (одну таблицю, тільки схему, тільки дані);
#   • відновлюється паралельно (-j) — на великій базі це хвилини замість годин.
#  Простий .sql зручний тільки тим, що його можна прочитати очима.
# ═════════════════════════════════════════════════════════════════════════════
set -euo pipefail
# -e  впасти на першій помилці (а не бадьоро продовжити з биттям даних)
# -u  впасти на невизначеній змінній (замість підстановки порожнього рядка)
# -o pipefail  впасти, якщо помер будь-хто в конвеєрі, а не тільки останній

cd "$(dirname "$0")/.."

# Читаємо DATABASE_URL з .env, якщо він не заданий ззовні.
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

# --network=host потрібен, щоб контейнер бачив localhost:5433 хоста.
# Для хмарної бази (Neon) це не обовʼязково, але й не заважає.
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

# ⚠️ ЩО ЦЕЙ ДАМП НЕ МІСТИТЬ: фотографії.
# Вони лежать у R2 (або на диску), а в базі — тільки ключі.
# Повний бекап = дамп БД + вміст бакета. Для R2:
#   rclone sync r2:domivka-photos ./backups/photos
