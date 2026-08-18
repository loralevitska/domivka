import type { Category, Item, Location, Prisma, Purchase } from '@prisma/client';
import { publicUrl } from '../storage/storage.service';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  МАПЕР: сутність БД → відповідь API
 *
 *  Навіщо взагалі окремий шар, якщо можна просто `return item`?
 *
 *  1. DECIMAL НЕ Є ЧИСЛОМ.
 *     Prisma віддає Decimal-обʼєкт (бібліотека decimal.js), а не number.
 *     `item.quantity * 2` мовчки дасть NaN, а JSON.stringify перетворить
 *     його на рядок "10.5". Фронт отримає то число, то рядок — залежно від
 *     того, через що дані пройшли. Класична пастка першого проєкту з Prisma.
 *
 *     Чому ж тоді Decimal, а не звичайний float? Бо float — двійковий дріб:
 *     0.1 + 0.2 === 0.30000000000000004. Для «1.5 кг гречки» ще терпимо,
 *     для грошей — неприпустимо. Правило: у БД numeric, на межі — явне
 *     перетворення.
 *
 *  2. ЗАХИСТ ВІД ВИТОКУ ПОЛІВ.
 *     Повертаючи сутність напряму, ти обіцяєш клієнту всю таблицю назавжди.
 *     Додала колонку `internalNote` — вона поїхала в API сама собою.
 *     Явний мапер робить контракт видимим і навмисним.
 *
 *  3. КОНТРАКТ НЕ ЗАЛЕЖИТЬ ВІД СХЕМИ.
 *     Перейменувала колонку — правиш один мапер, а не всіх клієнтів.
 * ═════════════════════════════════════════════════════════════════════════════
 */

type ItemWithRelations = Item & {
  category?: Category | null;
  location?: Location | null;
  purchases?: Purchase[];
};

/** Decimal | null → number | null. Одне місце, де відбувається перетворення. */
const toNumber = (value: Prisma.Decimal | null): number | null =>
  value === null ? null : Number(value);

export function mapPurchase(purchase: Purchase) {
  return {
    id: purchase.id,
    shopName: purchase.shopName,
    url: purchase.url,
    price: toNumber(purchase.price),
    currency: purchase.currency,
    amount: toNumber(purchase.amount),
    unit: purchase.unit,
    purchasedAt: purchase.purchasedAt.toISOString(),
    note: purchase.note,
    // Похідне значення рахуємо на сервері, а не на фронті: так усі клієнти
    // (веб, майбутній мобільний) рахують однаково. Ділення на нуль перевіряємо
    // явно — інакше отримаємо Infinity, який JSON.stringify перетворить у null.
    pricePerUnit:
      purchase.price !== null && purchase.amount !== null && Number(purchase.amount) > 0
        ? Number((Number(purchase.price) / Number(purchase.amount)).toFixed(2))
        : null,
  };
}

export function mapItem(item: ItemWithRelations) {
  const quantity = Number(item.quantity);
  const minQuantity = toNumber(item.minQuantity);

  return {
    id: item.id,
    name: item.name,
    description: item.description,
    quantity,
    unit: item.unit,
    minQuantity,
    // Прапорець «пора купувати» рахує сервер. Логіка «що вважається малим
    // залишком» має жити в одному місці, інакше веб і мобілка почнуть
    // розходитись у показаннях.
    isLow: minQuantity !== null && quantity <= minQuantity,
    // У БД лежить КЛЮЧ ('photos/abc.webp'), а не URL. Повну адресу збираємо
    // тут, на межі API, з PUBLIC_UPLOADS_BASE. Переїхали з локального диска
    // на R2 чи на CDN — змінили одну змінну середовища, і всі старі записи
    // працюють далі. Якби в базі лежав повний URL, довелося б переписувати
    // мільйон рядків міграцією.
    // Сирий ключ теж віддаємо: він потрібен формі редагування, щоб
    // повернути його назад без змін. Виводити ключ з URL на фронті
    // (відрізаючи префікс рядком) — крихко: змінився PUBLIC_UPLOADS_BASE,
    // і парсинг зламався.
    photoPath: item.photoPath,
    photoUrl: publicUrl(item.photoPath),
    // Мініатюра виводиться з того ж ключа за угодою про іменування.
    // Компроміс: не тримаємо другу колонку в БД, але й не можемо мати
    // мініатюру з іншим імʼям. Для нашого випадку — правильний обмін.
    photoThumbUrl: item.photoPath ? publicUrl(item.photoPath.replace(/\.webp$/, '_thumb.webp')) : null,
    notes: item.notes,
    // version віддаємо клієнту навмисно: він поверне його при збереженні,
    // і так працює оптимістичний лок (див. items.service.ts → update).
    version: item.version,
    category: item.category
      ? { id: item.category.id, name: item.category.name, slug: item.category.slug, icon: item.category.icon }
      : null,
    location: item.location
      ? { id: item.location.id, name: item.location.name, kind: item.location.kind, icon: item.location.icon }
      : null,
    purchases: item.purchases?.map(mapPurchase) ?? undefined,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export type ItemResponse = ReturnType<typeof mapItem>;
