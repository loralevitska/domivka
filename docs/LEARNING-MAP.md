# 🗺 Мапа: тема з довідника → де вона живе в коді

Довідник пояснює **як воно влаштоване**. Цей проєкт показує, **як воно ламається**.

Колонка «Пріоритет» — це той самий робочий список слабких зон:
🔴 закрити першою · 🟠 друга черга · 🟡 бонус

Колонка «Що там побачиш» описує не «є код на цю тему», а **що конкретно з цим кодом зробити**.

---

## A. Безпека, мережа, транспорт

| Пр. | Тема | Файл | Що там побачиш |
|---|---|---|---|
| 🟠 | Ліміт розміру тіла, DoS одним запитом | `apps/api/src/main.ts` | `json({ limit: '256kb' })` і пояснення, чому без цього 50 МБ кладуть процес |
| 🟠 | `x-request-id` і спостережуваність | `apps/api/src/main.ts` | наскрізний ідентифікатор, який потім видно у відповіді й у кожному лозі |
| 🟡 | CORS — це захист **браузера**, не сервера | `apps/api/src/main.ts` | `enableCors` + коментар, чому curl на CORS начхав |
| 🟡 | Чому в проєкті CORS майже не потрібен | `apps/web/next.config.mjs` | rewrites роблять фронт і API одним origin — і куки «просто працюють» |
| 🔴 | PII в логах | `apps/api/src/common/filters/all-exceptions.filter.ts` | повна помилка в лог, назовні — тільки безпечне |
| 🟠 | Захист від SQL-ін'єкції — це **параметризація**, а не санітизація | `apps/api/src/search/search.service.ts` | `$queryRaw` з тегованим шаблоном + що зробив би `$queryRawUnsafe` |
| 🟠 | Mass assignment | `apps/api/src/common/pipes/zod-validation.pipe.ts` | Zod `strip` викидає невідомі поля до того, як вони дійдуть до `create()` |
| 🟠 | Rate limiting, ключ за IP і чому цього мало | `apps/api/src/app.module.ts`, `auth.controller.ts` | глобальний ліміт + окремий жорсткий на логін |
| 🟡 | Безпека завантаження файлів | `apps/api/src/uploads/uploads.controller.ts` | білий список, свої імена файлів, path traversal, і чесний список того, чого тут **немає** |
| 🟡 | Безпекові заголовки | `apps/api/src/main.ts` | `helmet` і що саме він виставляє |

---

## B. Бази даних 🔴 *головна прогалина*

| Пр. | Тема | Файл | Що там побачиш |
|---|---|---|---|
| 🔴 | **ACID по буквах** | `prisma/sql/isolation-playground.sql`, дослід 1 | атомарність руками: `BEGIN` → `INSERT` → `ROLLBACK`, і чому друге вікно нічого не бачить |
| 🔴 | **Транзакція і її межі** | `apps/api/src/auth/auth.service.ts` → `register()` | 5 сутностей однією транзакцією; чому bcrypt **за** її межами |
| 🔴 | Що НЕ можна класти в транзакцію | `apps/api/src/items/items.service.ts` → `create()` | HTTP-виклики, пул конекшнів, transactional outbox |
| 🔴 | Усі запити через `tx`, а не `this.prisma` | `apps/api/src/auth/auth.service.ts` | найпідступніша бага транзакцій: частина запитів іде повз |
| 🔴 | **Рівні ізоляції та їхні аномалії** | `prisma/sql/isolation-playground.sql`, досліди 6–7 | non-repeatable read вживу; REPEATABLE READ; `40001` на SERIALIZABLE |
| 🔴 | **Lost update** | `prisma/sql/isolation-playground.sql`, дослід 2 | дві транзакції, обидві успішні, дані неправильні |
| 🔴 | **Чому транзакція не рятує** | `apps/api/src/items/items.service.ts` → `adjustQuantity()` | великий коментар: READ COMMITTED + read-modify-write = гонка |
| 🔴 | **Атомарний умовний UPDATE** | там само | `SET quantity = quantity + $delta WHERE ... AND quantity + $delta >= 0` |
| 🔴 | Доказ на 50 паралельних запитах | `apps/api/scripts/race-test.ts` | наївний код проти атомарного, поруч, з цифрами |
| 🔴 | **Песимістичний лок** | `prisma/sql/isolation-playground.sql`, дослід 4 | `SELECT ... FOR UPDATE`, друге вікно чекає |
| 🔴 | **Оптимістичний лок** | `apps/api/src/items/items.service.ts` → `update()` | колонка `version`, `updateMany` → 0 рядків → 409 |
| 🔴 | **Дедлок** | `prisma/sql/isolation-playground.sql`, дослід 8 | `40P01` своїми очима + детермінований порядок локів |
| 🟠 | Унікальний індекс як захист від гонки | `apps/api/src/auth/auth.service.ts`, `households.service.ts` | ніякого «перевір і встав» — ловимо `23505` → 409 |
| 🟠 | **Складені індекси й порядок колонок** | `prisma/schema.prisma`, `explain-playground.sql` крок 3 | телефонний довідник: прізвище → ім'я |
| 🟠 | Часткові й функціональні індекси | `prisma/sql/extras.sql` | те, чого Prisma не вміє, і чому воно живе окремо |
| 🟠 | GIN + `pg_trgm` для `ILIKE '%…%'` | `prisma/sql/extras.sql`, розділ 3 | чому B-tree тут безсилий |
| 🟠 | **`EXPLAIN (ANALYZE, BUFFERS)`** | `prisma/sql/explain-playground.sql` крок 1 | що читати в плані: Seq Scan, rows vs actual, buffers |
| 🟠 | Чому індекс не використовується — 4 причини | там само, крок 2 | функція над колонкою, `LIKE '%…'`, селективність, типи |
| 🟠 | **N+1** | `apps/api/src/items/items.service.ts` → `list()` | `include` замість циклу; як побачити через `PRISMA_LOG_QUERIES` |
| 🟠 | N+1 у рекурсії | `apps/api/src/search/search.service.ts` → `buildPaths()` | 30 шляхів одним CTE замість 30 запитів |
| 🟠 | **OFFSET проти keyset** | `apps/api/src/common/pagination.ts`, `explain-playground.sql` крок 4 | O(offset) проти сталого часу; чому курсор — це пара `(createdAt, id)` |
| 🟠 | `LEFT JOIN`, який став `INNER` | `explain-playground.sql` крок 6 | умова в `ON` проти умови в `WHERE` |
| 🟡 | Рекурсивний CTE вгору й униз | `apps/api/src/locations/locations.service.ts` | `getPath()` і `subtreeIds()`, захист від зациклення |
| 🟡 | Типи: `numeric` для грошей, `timestamptz` для часу | `prisma/schema.prisma`, `items/item.mapper.ts` | чому не float і що робити з `Decimal` на межі API |
| 🟡 | Enum у БД — чому краще `text` + `CHECK` | `prisma/schema.prisma`, `extras.sql` розділ 5 | і як це поєднується з union-типом у TS |
| 🟡 | Soft delete і його пастка | `apps/api/src/items/items.service.ts` → `remove()` | унікальний індекс не знає про `deletedAt` |
| 🟡 | Довга транзакція, bloat, `idle in transaction` | `isolation-playground.sql`, дослід 9 | `pg_stat_activity` і таймаути |
| 🟡 | Чи корисні твої індекси | `explain-playground.sql` крок 7 | `pg_stat_user_indexes`, `idx_scan = 0` |

---

## C. Надійність

| Пр. | Тема | Файл | Що там побачиш |
|---|---|---|---|
| 🟡 | **Ідемпотентність** | `apps/api/src/common/idempotency/idempotency.service.ts` | повний цикл: вставка ключа → 23505 → віддати збережену відповідь |
| 🟡 | `Idempotency-Key` як у Stripe | `apps/api/src/shopping-list/shopping-list.controller.ts` | заголовок, і чому ключ належить наміру, а не спробі |
| 🟡 | Два рівні захисту від дублів | `apps/api/src/shopping-list/shopping-list.service.ts` → `addItem()` | ключ проти повтору запиту + унікальний індекс проти дубля сутності |
| 🟡 | Звільнення ключа при помилці | `idempotency.service.ts` | інакше клієнт назавжди заблокований |
| 🟡 | **Retry з backoff і jitter** | `apps/api/src/prisma/prisma.service.ts` → `transactionWithRetry()` | ретрай на `40001`/`40P01` і чому без jitter буде друга хвиля |
| 🟡 | Ретрай безпечний тільки для ідемпотентного | `apps/web/src/app/providers.tsx` | `mutations: { retry: 0 }` і пояснення |
| 🟠 | **Коди відповідей** | `apps/api/src/common/filters/all-exceptions.filter.ts` | повна мапа 400/401/403/404/409/422/429/500/503 з поясненням різниці |
| 🟠 | 503 замість 500, коли лежить БД | там само | і чому це різні речі для клієнта й балансувальника |
| 🟡 | **Graceful shutdown** | `apps/api/src/main.ts`, `prisma.service.ts` | `enableShutdownHooks` + закриття пулу |
| 🟡 | **liveness vs readiness** | `apps/api/src/health/health.controller.ts` | чому перевірка БД у `/live` = нескінченні рестарти |
| 🟡 | Прибирання старих ключів і крон у кількох інстансах | `idempotency.service.ts` → `cleanup()` | чому крон у процесі ламається при масштабуванні |

---

## D. Node.js

| Пр. | Тема | Файл | Що там побачиш |
|---|---|---|---|
| 🟡 | Однопотоковість і CPU-bound | `apps/api/src/auth/auth.service.ts` | bcrypt блокує event loop — і що з цим роблять |
| 🟠 | `Promise.all` проти послідовних `await` | `apps/api/src/items/items.service.ts` → `stats()` | три запити паралельно + коли треба `allSettled` і обмеження конкурентності |
| 🟠 | DTO і валідація на межі | `apps/api/src/*/**.dto.ts` | Zod-схема → `z.infer` → один тип на рантайм і компайл-тайм |
| 🟠 | `undefined` vs `null` у PATCH | `apps/api/src/items/items.dto.ts`, `items.service.ts` → `toUpdateData()` | «не чіпай поле» проти «очисти поле» |
| 🟡 | Централізований обробник помилок | `all-exceptions.filter.ts` | замість try/catch у кожному хендлері |
| 🟡 | Операційні vs програмерські помилки | там само | що обробляємо, а що логуємо й падаємо |

---

## E. TypeScript

| Пр. | Тема | Файл | Що там побачиш |
|---|---|---|---|
| 🟠 | `unknown` замість `any` на межі | `apps/api/src/common/pipes/zod-validation.pipe.ts` | і різниця між ними одним реченням |
| 🟠 | Union рядків замість `enum` | `apps/api/src/common/types.ts` | `as const` + `typeof[number]` — одне джерело правди |
| 🟡 | Discriminated union | `apps/api/src/common/types.ts` → `Result<T, E>` | звуження типу по полю `ok` |
| 🟡 | Три параметри `ZodType<Out, Def, In>` | `zod-validation.pipe.ts` | чому схема з `.transform()` не компілюється як `ZodSchema<T>` |
| 🟡 | Типобезпечні словники локалізації | `apps/web/src/i18n/dictionaries.ts` | забула переклад → помилка компіляції |
| 🟡 | Коли `as` виправданий | `apps/api/src/auth/auth.module.ts`, `prisma.service.ts` | два чесні випадки з поясненням |

---

## F. React / Next.js

| Пр. | Тема | Файл | Що там побачиш |
|---|---|---|---|
| 🟠 | **`setState` під капотом** | `apps/web/src/components/quantity-stepper.tsx` | чому `count` після `setCount` ще старий; замикання |
| 🟠 | **Batching і функціональний оновлювач** | там само | `setCount(c => c+1)` — це «атомарний UPDATE» для React |
| 🟠 | Паралель: lost update ↔ stale closure | там само | один клас помилки, дві мови |
| 🟠 | **`key={index}` — це баг** | `apps/web/src/components/item-card.tsx` | великий розбір reconciliation + як відтворити |
| 🟠 | Коли `key={index}` допустимий | `apps/web/src/components/states.tsx` | скелетони — і чому саме вони |
| 🟠 | Скидання стану через `key` | `apps/web/src/app/items/[itemId]/page.tsx` | замість «нелегітимного» useEffect |
| 🟠 | **Коли useEffect НЕ потрібен** | `apps/web/src/components/item-form.tsx` | похідне значення рахується в рендері |
| 🟠 | Коли useEffect потрібен | `search-box.tsx`, `household-context.tsx` | таймер і localStorage — синхронізація із зовнішнім світом |
| 🟠 | **Cleanup і StrictMode** | `apps/web/src/components/search-box.tsx` | `clearTimeout` у cleanup; подвійний виклик у dev — це фіча |
| 🔴 | **Race condition при фетчі** | там само | три способи фіксу: ignore-флаг, AbortController, React Query |
| 🟠 | Контекст ререндерить усіх споживачів | `apps/web/src/i18n/i18n-context.tsx` | чому `value` обгорнуто в `useMemo` — і що це не оптимізація, а коректність |
| 🟠 | Коли `useMemo`/`useCallback` **не** потрібні | `apps/web/src/components/location-tree.tsx` | і три випадки, коли потрібні |
| 🟠 | Коли `useCallback` потрібен обʼєктивно | `apps/web/src/app/search/page.tsx` | функція в залежностях чужого useEffect |
| 🟠 | **Server state ≠ client state** | `apps/web/src/lib/household-context.tsx` | «більшість того, що кладуть у Redux, — це кеш сервера» |
| 🟠 | Ключі кешу React Query | `apps/web/src/lib/queries.ts` | ієрархічні масиви, і чому забутий `householdId` = чужі дані |
| 🟠 | **Оптимістичні апдейти з відкатом** | `queries.ts` → `useAdjustQuantity`, `useToggleShoppingItem` | cancelQueries → знімок → відкат → інвалідація |
| 🟠 | `staleTime`, `refetchOnWindowFocus`, дедуплікація | `apps/web/src/app/providers.tsx` | що вимкнено й чому саме тут |
| 🟠 | `QueryClient` у `useState`, а не в модулі | там само | інакше на сервері один кеш на всіх — це витік даних |
| 🟡 | Controlled vs uncontrolled | `apps/web/src/components/item-form.tsx` | і чому «залежить», а не «controlled кращий» |
| 🟡 | RSC vs client components | `apps/web/src/app/layout.tsx`, `providers.tsx` | `'use client'` — це межа, а не прапорець |
| 🟡 | `NEXT_PUBLIC_` і секрети | `apps/web/next.config.mjs`, `.env.example` | що потрапляє в бандл |
| 🟡 | `useSearchParams` і Suspense | `apps/web/src/app/search/page.tsx` | чому без Suspense падає збірка |
| 🟡 | Чотири стани екрана (включно з **порожнім**) | `apps/web/src/components/states.tsx` | той, який забувають |
| 🟡 | Доступність: `aria-*`, фокус, тач-цілі 44px | `states.tsx`, `quantity-stepper.tsx`, `app-shell.tsx`, `globals.css` | і чому колір не може бути єдиним носієм сенсу |

---

## G. Що з цього проєкту переноситься на їхній домен (LLM/підписки)

Rist Labs роблять AI-коуча за підпискою. Прямої LLM-частини тут немає, але механіка збігається один в один — це і треба проговорити на співбесіді:

| Їхній кейс | Що в цьому проєкті те саме |
|---|---|
| Вебхук Stripe прийшов двічі | `idempotency.service.ts` — той самий патерн: at-least-once, дедуп по унікальному ключу |
| Списання підписки й запис у БД мають бути узгоджені | `items.service.ts` → `create()` — чому зовнішні виклики за межами транзакції, outbox |
| OpenAI повернув 429 | `prisma.service.ts` → `transactionWithRetry()` — backoff + jitter, ретрай тільки безпечного |
| Юзер побачив чужу історію чату | `household-access.service.ts` — object-level authorization, 404 замість 403 |
| Історія розмови на 1000 повідомлень | keyset-пагінація в `items.service.ts` → `list()` |
| Стрімінг відповіді й скасування | `AbortSignal` в `api-client.ts`; SSE — у `docs/ROADMAP.md` |
| Порахувати activation/retention | `docs/ROADMAP.md`, розділ про події й аналітику |

---

## Як цим користуватись

1. Відкрий файл із колонки «Файл» і прочитай коментар над кодом — він пояснює **чому**, а не **що**.
2. Знайди відповідну вправу в `docs/EXERCISES.md` і зроби її руками.
3. Проговори вголос питання з вправи. Якщо збиваєшся — повернись до коментаря.
4. Позначай ✅ прямо в цьому файлі. Через тиждень буде видно прогрес.
