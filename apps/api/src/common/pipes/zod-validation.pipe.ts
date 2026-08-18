import { BadRequestException, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import { ZodError, type ZodType, type ZodTypeDef } from 'zod';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ВАЛІДАЦІЯ НА МЕЖІ СИСТЕМИ
 *
 *  Правило: усе, що прийшло ззовні, — `unknown`, поки не пройшло схему.
 *  Не `any`. Різниця принципова:
 *    any     — «вимкни перевірки, я знаю, що роблю» (не знаєш);
 *    unknown — «тип поки невідомий, спочатку доведи, що це саме те».
 *
 *  Zod дає обидва світи одразу:
 *    const schema = z.object({ name: z.string().min(1) });
 *    type Dto = z.infer<typeof schema>;   ← тип виводиться зі схеми
 *  Одне джерело правди для рантайму й компайл-тайму. Змінила схему — тип
 *  змінився сам, і всі місця, де він використовується, підсвітились помилками.
 *
 *  ⚠️ ЩО ТУТ НАЙВАЖЛИВІШЕ І ЩО ПРОПУСКАЮТЬ ЧАСТІШЕ ЗА ВСЕ:
 *  z.object() за замовчуванням ВИКИДАЄ невідомі поля (strip). Це і є захист
 *  від mass assignment: клієнт присилає { name: 'Скотч', householdId: 'чужий-id',
 *  version: 999 }, а до сервісу доїде тільки те, що описано в схемі.
 *  Без цього спред `data: { ...body }` у prisma.create() — це дірка,
 *  через яку клієнт задає будь-яке поле таблиці.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export class ZodValidationPipe<TOut> implements PipeTransform<unknown, TOut> {
  /**
   * ZodType<TOut, ZodTypeDef, unknown> — три параметри, а не один.
   * Це важливо для схем із .transform() і .default(): тип ВХОДУ там інший,
   * ніж тип ВИХОДУ (у query-параметрах приходить рядок 'true', а на виході
   * маємо boolean). Якщо описати схему як ZodSchema<T>, TS вимагатиме,
   * щоб вхід і вихід збігалися, і схеми з перетвореннями не скомпілюються.
   */
  constructor(private readonly schema: ZodType<TOut, ZodTypeDef, unknown>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): TOut {
    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        // Тіло помилки — МАШИНО-ЧИТАБЕЛЬНЕ. Фронт має вміти підсвітити
        // конкретне поле форми, а не показати рядок «щось не так».
        // Формат { path, code, message } — де-факто стандарт.
        throw new BadRequestException({
          error: 'VALIDATION_FAILED',
          message: 'Дані не пройшли перевірку',
          details: error.errors.map((issue) => ({
            path: issue.path.join('.'),
            code: issue.code,
            message: issue.message,
          })),
        });
      }
      throw error;
    }
  }
}

/** Зручний хелпер: @Body(zodBody(createItemSchema)) */
export const zodBody = <TOut>(schema: ZodType<TOut, ZodTypeDef, unknown>): ZodValidationPipe<TOut> =>
  new ZodValidationPipe(schema);
