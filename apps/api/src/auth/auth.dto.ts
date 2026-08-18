import { z } from 'zod';
import { LOCALES } from '../common/types';

/**
 * DTO = контракт межі системи.
 *
 * Схема Zod тут — єдине джерело правди: з неї виводиться TS-тип (z.infer),
 * нею ж перевіряється рантайм. Не буває ситуації «тип каже одне, а прилетіло інше».
 */

export const registerSchema = z.object({
  // .email() ловить синтаксис, але НЕ існування адреси. Семантична перевірка
  // (чи існує домен, чи це не одноразова пошта) — окремий крок, і в реальному
  // продукті це лист із підтвердженням.
  email: z.string().trim().toLowerCase().email('Некоректна адреса пошти'),

  // Мінімум 8 символів — компроміс. NIST зараз радить довжину замість
  // «обовʼязково велика літера, цифра і символ»: складні правила женуть людей
  // у Passw0rd! і менеджери паролів не потрібні.
  password: z.string().min(8, 'Мінімум 8 символів').max(200),

  name: z.string().trim().min(1, 'Вкажіть імʼя').max(80),
  locale: z.enum(LOCALES).default('uk'),

  // Назва першої домівки — створюється разом з користувачем в одній транзакції.
  householdName: z.string().trim().min(1).max(80).default('Моя домівка'),

  /**
   * Інвайт-код. Обовʼязковий лише при REGISTRATION_MODE=invite.
   *
   * Схема не робить його required, бо режим — це рантайм-конфіг, а не тип.
   * Перевірку робить сервіс: там, де відомий режим. Схема відповідає за
   * ФОРМУ даних, сервіс — за БІЗНЕС-ПРАВИЛА. Змішувати їх — типова помилка,
   * після якої DTO починає читати змінні середовища.
   */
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
