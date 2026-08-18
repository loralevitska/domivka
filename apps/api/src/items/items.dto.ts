import { z } from 'zod';

/**
 * Кількість приходить із форми рядком ('1.5'), а іноді числом.
 * z.coerce.number() приводить обидва варіанти до number і одразу відсіює
 * 'півтора' і порожній рядок.
 *
 * ⚠️ Тонкість, про яку забувають: coerce перетворює '' на 0, а null на 0.
 * Тому для необовʼязкових полів порядок такий: спочатку .optional(),
 * а на фронті порожній інпут перетворюємо на undefined, а не на ''.
 */
const quantitySchema = z.coerce
  .number({ invalid_type_error: 'Кількість має бути числом' })
  .min(0, 'Кількість не може бути відʼємною')
  .max(1_000_000);

export const purchaseInputSchema = z.object({
  shopName: z.string().trim().max(120).optional(),
  // .url() перевіряє форму, але не те, що посилання живе.
  // Це нормально: перевіряти доступність URL синхронно на запис — погана ідея
  // (зовнішній виклик усередині обробника = непередбачуваний час відповіді).
  url: z.string().trim().url('Некоректне посилання').max(2000).optional(),
  price: z.coerce.number().min(0).max(100_000_000).optional(),
  currency: z.string().trim().length(3).default('UAH'),
  amount: z.coerce.number().min(0).optional(),
  unit: z.string().trim().max(20).optional(),
  purchasedAt: z.coerce.date().optional(),
  note: z.string().trim().max(500).optional(),
});
export type PurchaseInput = z.infer<typeof purchaseInputSchema>;

export const createItemSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(120),
  description: z.string().trim().max(1000).optional(),

  // .uuid() тут не про красу: без нього невалідний рядок долетить до Postgres
  // і поверне 500 замість чесного 400.
  categoryId: z.string().uuid().nullish(),
  locationId: z.string().uuid().nullish(),

  quantity: quantitySchema.default(1),
  unit: z.string().trim().min(1).max(20).default('шт'),
  minQuantity: quantitySchema.optional(),

  notes: z.string().trim().max(2000).optional(),
  photoPath: z.string().trim().max(300).nullish(),

  // Покупки створюються разом із річчю — в ОДНІЙ транзакції.
  purchases: z.array(purchaseInputSchema).max(20).default([]),
});
export type CreateItemDto = z.infer<typeof createItemSchema>;

/**
 * ОНОВЛЕННЯ. Зверни увагу на два різні «нічого»:
 *   поле відсутнє  → не чіпаємо
 *   поле = null    → явно очищаємо (прибрати категорію)
 * Для PATCH це два РІЗНІ наміри, і .nullish() дозволяє їх розрізнити.
 * Якби ми взяли .optional() без null, «прибрати категорію» було б неможливо.
 */
export const updateItemSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).nullish(),
  categoryId: z.string().uuid().nullish(),
  locationId: z.string().uuid().nullish(),
  unit: z.string().trim().min(1).max(20).optional(),
  minQuantity: quantitySchema.nullish(),
  notes: z.string().trim().max(2000).nullish(),
  photoPath: z.string().trim().max(300).nullish(),

  /**
   * ВЕРСІЯ — обовʼязкове поле, і це принципово.
   * Клієнт зобовʼязаний сказати, яку саме версію він редагував.
   * Не збіглась → 409 → «дані змінились, перечитай».
   * Без цього той, хто зберіг останнім, тихо затирає чужі зміни.
   */
  version: z.coerce.number().int().min(0),
});
export type UpdateItemDto = z.infer<typeof updateItemSchema>;

/**
 * Зміна кількості — ОКРЕМИЙ ендпойнт, а не частина update.
 *
 * Чому окремий: це інша операція за своєю природою. Редагування картки —
 * рідкісна дія одного користувача (оптимістичний лок доречний).
 * «Взяв одну банку» — часта конкурентна дія (потрібен атомарний UPDATE,
 * і version тут тільки заважав би: два члени родини не мають отримувати
 * 409 через те, що обидва щось узяли).
 */
export const adjustQuantitySchema = z.object({
  /** Дельта: +1 поклали, -1 узяли. Саме дельта, а не нове значення! */
  delta: z.coerce
    .number()
    .refine((value) => value !== 0, 'Дельта не може бути нулем')
    .refine((value) => Math.abs(value) <= 100_000, 'Завелика зміна'),
});
export type AdjustQuantityDto = z.infer<typeof adjustQuantitySchema>;

export const listItemsQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  /** true → показати тільки те, що закінчується */
  lowOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export type ListItemsQuery = z.infer<typeof listItemsQuerySchema>;
