import { z } from 'zod';

export const createHouseholdSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(80),
  /** Наповнити стандартними кімнатами й категоріями */
  withDefaults: z.boolean().default(true),
});
export type CreateHouseholdDto = z.infer<typeof createHouseholdSchema>;

export const updateHouseholdSchema = z.object({
  name: z.string().trim().min(1).max(80),
});
export type UpdateHouseholdDto = z.infer<typeof updateHouseholdSchema>;

export const addMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});
export type AddMemberDto = z.infer<typeof addMemberSchema>;
