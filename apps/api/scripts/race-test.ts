/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  RACE TEST — доказ того, що атомарний UPDATE справді працює
 *
 *  ЗАПУСК (API має бути піднятий, база засіджена):
 *      npm run race-test
 *
 *  Що робить скрипт:
 *    ЧАСТИНА 1. Відтворює LOST UPDATE наївним кодом (читаю → рахую → пишу)
 *               прямо через Prisma. Ти побачиш, як зникають оновлення.
 *    ЧАСТИНА 2. Робить те саме через справжній ендпойнт API, який
 *               використовує атомарний UPDATE. Нічого не губиться.
 *
 *  ⚠️ ГОЛОВНА ДУМКА, ЯКУ ВАРТО ЗАБРАТИ:
 *  такі баги НЕ ЛОВЛЯТЬСЯ послідовними тестами. Тест «взяв один рулон →
 *  стало на один менше» проходить ідеально, а в проді дані розʼїжджаються.
 *  Потрібен саме паралельний тест — і на співбесіді фраза «я б написала
 *  інтеграційний тест, який стріляє 50 паралельних запитів і асертить
 *  рівно один успіх» коштує дуже дорого.
 * ═════════════════════════════════════════════════════════════════════════════
 */
import { PrismaClient, Prisma } from '@prisma/client';

const API = process.env.API_URL ?? 'http://localhost:4000';
const EMAIL = process.env.DEMO_EMAIL ?? 'lora@domivka.local';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'domivka123';
const CONCURRENCY = 50;

const prisma = new PrismaClient();

function line(char = '─'): void {
  console.log(char.repeat(78));
}

async function main(): Promise<void> {
  const item = await prisma.item.findFirst({ where: { name: 'Скотч' } });
  if (!item) {
    console.error('Не знайшла річ «Скотч». Спершу: npm run seed');
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ЧАСТИНА 1. НАЇВНИЙ КОД → LOST UPDATE
  // ═══════════════════════════════════════════════════════════════════════════
  line('═');
  console.log('ЧАСТИНА 1. Наївний код: read → compute → write');
  line('═');

  await prisma.item.update({
    where: { id: item.id },
    data: { quantity: new Prisma.Decimal(CONCURRENCY) },
  });
  console.log(`Початкова кількість: ${CONCURRENCY}`);
  console.log(`Запускаю ${CONCURRENCY} паралельних «взяв одну штуку»…`);

  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      // ❌ ОСЬ ВІН, АНТИПАТЕРН — рівно те, що пишуть за замовчуванням:
      const current = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });

      // ← у цьому проміжку інші запити читають ТЕ САМЕ значення
      const next = Number(current.quantity) - 1;

      if (next >= 0) {
        await prisma.item.update({
          where: { id: item.id },
          data: { quantity: new Prisma.Decimal(next) }, // ← значення порахував КОД
        });
      }
    }),
  );

  const afterNaive = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });
  const naive = Number(afterNaive.quantity);

  console.log(`Очікували: 0`);
  console.log(`Отримали:  ${naive}`);
  console.log(
    naive === 0
      ? '🤔 Цього разу пощастило — спробуй ще раз або підніми CONCURRENCY.'
      : `💥 LOST UPDATE: загубилось ${naive} оновлень із ${CONCURRENCY}.`,
  );
  console.log('');
  console.log('   Чому: обидва запити прочитали однакове значення й обидва');
  console.log('   записали свій результат. Одне оновлення затерло інше.');
  console.log('   Транзакція тут НЕ допомогла б: на READ COMMITTED вони так само');
  console.log('   побачили б однаковий стан і так само обидві закомітились.');
  console.log('');

  // ═══════════════════════════════════════════════════════════════════════════
  //  ЧАСТИНА 2. ЕНДПОЙНТ З АТОМАРНИМ UPDATE
  // ═══════════════════════════════════════════════════════════════════════════
  line('═');
  console.log('ЧАСТИНА 2. Ендпойнт API: UPDATE ... SET quantity = quantity - 1');
  line('═');

  const loginResponse = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });

  if (!loginResponse.ok) {
    console.error(`Не вдалось залогінитись (${loginResponse.status}). API піднятий? npm run dev:api`);
    process.exit(1);
  }

  const { token } = (await loginResponse.json()) as { token: string };

  await prisma.item.update({
    where: { id: item.id },
    data: { quantity: new Prisma.Decimal(CONCURRENCY) },
  });
  console.log(`Початкова кількість: ${CONCURRENCY}`);
  console.log(`Запускаю ${CONCURRENCY} паралельних POST /quantity {delta: -1}…`);

  const started = Date.now();
  const responses = await Promise.all(
    Array.from({ length: CONCURRENCY }, () =>
      fetch(`${API}/households/${item.householdId}/items/${item.id}/quantity`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          // Токен у заголовку, бо fetch у скрипті не тримає кукиджар.
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ delta: -1 }),
      }),
    ),
  );

  const ok = responses.filter((response) => response.ok).length;
  const conflicts = responses.filter((response) => response.status === 409).length;
  const throttled = responses.filter((response) => response.status === 429).length;

  const afterAtomic = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });
  const atomic = Number(afterAtomic.quantity);

  console.log(`Успішних (200):        ${ok}`);
  console.log(`Конфліктів (409):      ${conflicts}`);
  console.log(`Заблоковано лімітом:   ${throttled}`);
  console.log(`Кінцева кількість:     ${atomic}`);
  console.log(`Час:                   ${Date.now() - started} мс`);
  console.log('');

  // Головний інваріант: скільки запитів пройшло — стільки одиниць і зникло.
  // Це працює навіть якщо частину запитів зарізав rate limiter.
  const expected = CONCURRENCY - ok;
  if (atomic === expected) {
    console.log(`✅ ЖОДНОГО ВТРАЧЕНОГО ОНОВЛЕННЯ: ${ok} успішних → залишок ${atomic}.`);
  } else {
    console.log(`❌ Розбіжність: очікували ${expected}, отримали ${atomic}.`);
  }

  console.log('');
  line();
  console.log('ЩО РОБИТИ ДАЛІ:');
  console.log(' 1. Постав початкову кількість 5 і запусти знову — побачиш 409');
  console.log('    «стільки немає»: спрацювала умова AND quantity + delta >= 0.');
  console.log(' 2. Відкрий apps/api/src/items/items.service.ts → adjustQuantity()');
  console.log('    і прочитай великий коментар над методом.');
  console.log(' 3. Пройди prisma/sql/isolation-playground.sql — там та сама гонка');
  console.log('    руками в двох вікнах psql.');
  console.log(' 4. Якщо rate limiter заважає — підніми ліміт у app.module.ts');
  console.log('    або зменш CONCURRENCY.');
  line();
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
