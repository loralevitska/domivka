import { z } from 'zod';

const quantitySchema = z.coerce
  .number({ invalid_type_error: 'Кількість має бути числом' })
  .min(0, 'Кількість не може бути відʼємною')
  .max(1_000_000);

export const purchaseInputSchema = z.object({
  shopName: z.string().trim().max(120).optional(),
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

  categoryId: z.string().uuid().nullish(),
  locationId: z.string().uuid().nullish(),

  quantity: quantitySchema.default(1),
  unit: z.string().trim().min(1).max(20).default('шт'),
  minQuantity: quantitySchema.optional(),

  notes: z.string().trim().max(2000).optional(),
  photoPath: z.string().trim().max(300).nullish(),

  purchases: z.array(purchaseInputSchema).max(20).default([]),
});
export type CreateItemDto = z.infer<typeof createItemSchema>;

export const updateItemSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).nullish(),
  categoryId: z.string().uuid().nullish(),
  locationId: z.string().uuid().nullish(),
  unit: z.string().trim().min(1).max(20).optional(),
  minQuantity: quantitySchema.nullish(),
  notes: z.string().trim().max(2000).nullish(),
  photoPath: z.string().trim().max(300).nullish(),

  version: z.coerce.number().int().min(0),
});
export type UpdateItemDto = z.infer<typeof updateItemSchema>;

export const adjustQuantitySchema = z.object({
  delta: z.coerce
    .number()
    .refine((value) => value !== 0, 'Дельта не може бути нулем')
    .refine((value) => Math.abs(value) <= 100_000, 'Завелика зміна'),
});
export type AdjustQuantityDto = z.infer<typeof adjustQuantitySchema>;

export const listItemsQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  lowOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export type ListItemsQuery = z.infer<typeof listItemsQuerySchema>;
