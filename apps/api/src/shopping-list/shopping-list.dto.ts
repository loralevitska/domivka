import { z } from 'zod';

/**
 * Позиція списку: або посилання на існуючу річ, або довільний текст.
 *
 * .refine() на рівні обʼєкта — саме те місце, де перевіряють правила
 * «між полями». Одне поле окремо валідне, а разом вони суперечать —
 * такі перевірки не виражаються через типи, тому їх пишуть явно.
 * Той самий інваріант продубльовано CHECK-констрейнтом у БД (extras.sql):
 * код гарантує зручність, база — коректність.
 */
export const addShoppingItemSchema = z
  .object({
    itemId: z.string().uuid().optional(),
    customName: z.string().trim().min(1).max(120).optional(),
    quantity: z.coerce.number().min(0.001).max(100_000).default(1),
    unit: z.string().trim().min(1).max(20).default('шт'),
  })
  .refine((data) => Boolean(data.itemId) || Boolean(data.customName), {
    message: 'Вкажіть річ зі списку або власну назву',
    path: ['customName'],
  });
export type AddShoppingItemDto = z.infer<typeof addShoppingItemSchema>;

export const updateShoppingItemSchema = z.object({
  isDone: z.boolean().optional(),
  quantity: z.coerce.number().min(0.001).max(100_000).optional(),
  unit: z.string().trim().min(1).max(20).optional(),
});
export type UpdateShoppingItemDto = z.infer<typeof updateShoppingItemSchema>;

export const purchaseShoppingItemSchema = z.object({
  /** Скільки реально купили. За замовчуванням — скільки планували. */
  quantity: z.coerce.number().min(0).max(100_000).optional(),
  shopName: z.string().trim().max(120).optional(),
  price: z.coerce.number().min(0).max(100_000_000).optional(),
  currency: z.string().trim().length(3).default('UAH'),
  url: z.string().trim().url().max(2000).optional(),
});
export type PurchaseShoppingItemDto = z.infer<typeof purchaseShoppingItemSchema>;
