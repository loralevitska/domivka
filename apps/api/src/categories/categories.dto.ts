import { z } from 'zod';

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(60),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, 'Тільки латиниця, цифри й дефіс')
    .max(60)
    .optional(),
  icon: z.string().trim().max(8).nullish(),
  parentId: z.string().uuid().toLowerCase().nullish(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});
export type CreateCategoryDto = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();
export type UpdateCategoryDto = z.infer<typeof updateCategorySchema>;
