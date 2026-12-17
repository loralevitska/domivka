import { z } from 'zod';
import { LOCATION_KINDS } from '../common/types';

export const createLocationSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(80),
  kind: z.enum(LOCATION_KINDS).default('container'),
  parentId: z.string().uuid().nullish(),
  icon: z.string().trim().max(8).nullish(),
  photoPath: z.string().trim().max(300).nullish(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});
export type CreateLocationDto = z.infer<typeof createLocationSchema>;

export const updateLocationSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  kind: z.enum(LOCATION_KINDS).optional(),
  parentId: z.string().uuid().nullish(),
  icon: z.string().trim().max(8).nullish(),
  photoPath: z.string().trim().max(300).nullish(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
});
export type UpdateLocationDto = z.infer<typeof updateLocationSchema>;
