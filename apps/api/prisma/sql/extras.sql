-- ─────────────────────────────────────────────────────────────────────────────
--  extras.sql — те, чого Prisma не вміє описати у schema.prisma
--
--  ЗАПУСК:  npm run prisma:extras        (з apps/api або через npm run -w)
--  Виконується ПІСЛЯ міграцій. Файл ідемпотентний — можна ганяти скільки завгодно.
--
--  Навіщо окремий файл: Prisma DSL не підтримує часткові унікальні індекси,
--  CHECK-констрейнти, функціональні індекси й розширення Postgres. Це не вада
--  саме Prisma — будь-яка ORM рано чи пізно впирається в те, що БД вміє більше.
--  Нормальна практика: тримати такі речі в окремому SQL і застосовувати
--  міграцією.
--
--  ⚠️ ПРО ІМЕНА КОЛОНОК.
--  Prisma за замовчуванням робить колонки в camelCase: "householdId", а не
--  household_id. У Postgres нелапковані ідентифікатори приводяться до нижнього
--  регістру, тому householdId і "householdId" — це РІЗНІ речі. Звідси правило
--  для всього сирого SQL у цьому проєкті: назви колонок ЗАВЖДИ в подвійних
--  лапках. Забула лапки → 'column "householdid" does not exist'.
-- ─────────────────────────────────────────────────────────────────────────────


-- ── 1. РОЗШИРЕННЯ ────────────────────────────────────────────────────────────
-- pg_trgm дає індекси під пошук по підрядку (ILIKE '%скотч%').
-- Без нього такий пошук — це завжди Seq Scan: звичайний B-tree вміє тільки
-- префікс ('скотч%'), бо він відсортований зліва направо.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- unaccent прибирає діакритику. Для української майже не потрібен,
-- але корисний для змішаних укр/англ назв.
CREATE EXTENSION IF NOT EXISTS unaccent;


-- ── 2. ЧАСТКОВИЙ УНІКАЛЬНИЙ ІНДЕКС НА КОРЕНЕВІ ЛОКАЦІЇ ───────────────────────
-- Проблема: у schema.prisma є @@unique([householdId, parentId, name]).
-- Але для кімнат верхнього рівня parentId = NULL, а два NULL у SQL вважаються
-- РІЗНИМИ значеннями. Тобто дві кімнати «Кухня» створяться без жодної помилки.
--
-- ЕКСПЕРИМЕНТ (зроби його, це 30 секунд і воно запамʼятається назавжди):
--   1. НЕ застосовуючи цей файл, створи через UI дві кімнати «Кухня» → вийде.
--   2. Видали одну, застосуй extras.sql, спробуй ще раз → отримаєш 409.
CREATE UNIQUE INDEX IF NOT EXISTS locations_root_name_unique
  ON locations ("householdId", lower(name))
  WHERE "parentId" IS NULL;


-- ── 3. ІНДЕКС ПІД ПОШУК ПО ПІДРЯДКУ ──────────────────────────────────────────
-- Пошук «скотч» має знаходити «Скотч широкий» і «двосторонній скотч».
-- Це ILIKE '%...%', і B-tree тут безсилий. GIN + trigram — рятує.
--
-- ПЕРЕВІР САМА:
--   EXPLAIN ANALYZE SELECT * FROM items WHERE name ILIKE '%скотч%';
--   до створення індексу → Seq Scan
--   після                → Bitmap Index Scan on items_name_trgm_idx
-- (на 20 демо-рядках планувальник усе одно обере Seq Scan — він не дурний,
--  на маленькій таблиці це дешевше. Щоб побачити різницю, згенеруй 200k рядків
--  скриптом з prisma/sql/explain-playground.sql.)
CREATE INDEX IF NOT EXISTS items_name_trgm_idx
  ON items USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS items_description_trgm_idx
  ON items USING gin (description gin_trgm_ops);

CREATE INDEX IF NOT EXISTS locations_name_trgm_idx
  ON locations USING gin (name gin_trgm_ops);


-- ── 4. ЧАСТКОВИЙ ІНДЕКС ПІД «ЩО ТРЕБА КУПИТИ» ────────────────────────────────
-- Запит «покажи речі, які закінчуються» стосується малої частини таблиці.
-- Частковий індекс менший, швидший і не сповільнює INSERT для решти рядків.
CREATE INDEX IF NOT EXISTS items_low_stock_idx
  ON items ("householdId", "updatedAt" DESC)
  WHERE "deletedAt" IS NULL AND "minQuantity" IS NOT NULL;

-- Активні (невидалені) речі — 99% усіх запитів дивляться саме сюди.
CREATE INDEX IF NOT EXISTS items_active_idx
  ON items ("householdId", "createdAt" DESC, id DESC)
  WHERE "deletedAt" IS NULL;


-- ── 5. CHECK-КОНСТРЕЙНТИ ─────────────────────────────────────────────────────
-- Валідація в коді — це зручність. Валідація в БД — це гарантія.
-- Код можна обійти (скрипт, міграція, ручний UPDATE у psql), БД — ні.
-- Саме тому в schema.prisma role/kind/locale — це text, а не Prisma enum:
-- обмеження живе тут, а не в типі колонки, і його легко змінити.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memberships_role_check') THEN
    ALTER TABLE memberships
      ADD CONSTRAINT memberships_role_check CHECK (role IN ('owner', 'member'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_locale_check') THEN
    ALTER TABLE users
      ADD CONSTRAINT users_locale_check CHECK (locale IN ('uk', 'en'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'locations_kind_check') THEN
    ALTER TABLE locations
      ADD CONSTRAINT locations_kind_check CHECK (kind IN ('room', 'furniture', 'container'));
  END IF;

  -- Кількість не буває відʼємною. Це і є той інваріант, який захищає
  -- атомарний UPDATE у items.service.ts: навіть якщо в коді десь буде помилка,
  -- база не дасть піти в мінус.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_quantity_non_negative') THEN
    ALTER TABLE items
      ADD CONSTRAINT items_quantity_non_negative CHECK (quantity >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchases_price_non_negative') THEN
    ALTER TABLE purchases
      ADD CONSTRAINT purchases_price_non_negative CHECK (price IS NULL OR price >= 0);
  END IF;

  -- Позиція списку покупок має бути або привʼязана до речі, або мати свою назву.
  -- Порожній рядок без нічого — це сміття, і БД його не пропустить.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shopping_list_items_target_check') THEN
    ALTER TABLE shopping_list_items
      ADD CONSTRAINT shopping_list_items_target_check
      CHECK ("itemId" IS NOT NULL OR ("customName" IS NOT NULL AND length(trim("customName")) > 0));
  END IF;
END
$$;


-- ── 6. НЕОБОВʼЯЗКОВА ВПРАВА: soft delete + унікальність ──────────────────────
-- У schema.prisma стоїть @@unique([householdId, name]).
-- Питання на подумати: що станеться, якщо видалити «Скотч» (deletedAt = now())
-- і спробувати створити «Скотч» знову?
--
-- Відповідь: отримаєш 409, бо унікальний індекс не знає про мʼяке видалення.
-- Це реальний баг, який зустрічається в проді постійно.
--
-- Правильний фікс — розкоментуй і застосуй, коли захочеш побачити різницю:
--
--   ALTER TABLE items DROP CONSTRAINT IF EXISTS "items_householdId_name_key";
--   CREATE UNIQUE INDEX IF NOT EXISTS items_active_name_unique
--     ON items ("householdId", lower(name))
--     WHERE "deletedAt" IS NULL;
--
-- ⚠️ Після цього Prisma при наступному `migrate dev` побачить розбіжність
-- (drift) зі schema.prisma і запропонує повернути свій індекс. Це нормальна
-- ціна за ручні індекси; у справжньому проєкті такий SQL кладуть усередину
-- файлу міграції, а в схемі лишають коментар. Тепер ти знаєш, чому в командах
-- сперечаються про «ORM проти сирих міграцій».


-- ── 7. КОРИСНЕ ДЛЯ ВПРАВ ─────────────────────────────────────────────────────
-- Скільки разів реально використовувався кожен індекс.
-- Індекс, у якого idx_scan = 0 — це чистий мінус: він сповільнює запис і їсть
-- місце, не даючи нічого натомість.
COMMENT ON TABLE items IS
  'Речі. Перевірити користь індексів: SELECT relname, indexrelname, idx_scan FROM pg_stat_user_indexes WHERE relname = ''items'' ORDER BY idx_scan;';
