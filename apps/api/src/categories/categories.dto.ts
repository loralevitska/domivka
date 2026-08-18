import { z } from 'zod';

/**
 * slug генерується з назви, якщо його не передали.
 * Транслітерація тут навмисно проста: slug потрібен лише для URL і
 * стабільного ідентифікатора, а не для SEO.
 */
export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(60),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, 'Тільки латиниця, цифри й дефіс')
    .max(60)
    .optional(),
  icon: z.string().trim().max(8).nullish(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});
export type CreateCategoryDto = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();
export type UpdateCategoryDto = z.infer<typeof updateCategorySchema>;
