import { z } from 'zod';
import { LOCALES } from '../common/types';

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Некоректна адреса пошти'),

  password: z.string().min(8, 'Мінімум 8 символів').max(200),

  name: z.string().trim().min(1, 'Вкажіть імʼя').max(80),
  locale: z.enum(LOCALES).default('uk'),

  householdName: z.string().trim().min(1).max(80).default('Моя домівка'),

  inviteCode: z.string().trim().max(100).optional(),
});
export type RegisterDto = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
export type LoginDto = z.infer<typeof loginSchema>;

export const updateMeSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  locale: z.enum(LOCALES).optional(),
});
export type UpdateMeDto = z.infer<typeof updateMeSchema>;
