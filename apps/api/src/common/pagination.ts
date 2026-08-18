import { BadRequestException } from '@nestjs/common';
import type { Cursor } from './types';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  KEYSET (CURSOR) ПАГІНАЦІЯ
 *
 *  ЧОМУ НЕ OFFSET:
 *    SELECT * FROM items ORDER BY created_at DESC LIMIT 20 OFFSET 100000;
 *    База читає 100 020 рядків і викидає 100 000. Складність O(offset):
 *    що глибше сторінка, то повільніше. І це не лікується індексом.
 *
 *  ЯК ПРАЦЮЄ KEYSET:
 *    замість «пропусти N рядків» кажемо «дай те, що йде ПІСЛЯ ось цього рядка»:
 *      WHERE (created_at, id) < ($1, $2)
 *      ORDER BY created_at DESC, id DESC
 *      LIMIT 20
 *    Індекс одразу стрибає в потрібне місце. Час не залежить від глибини.
 *
 *  ⚠️ ЧОМУ ПАРА (created_at, id), А НЕ ПРОСТО created_at:
 *    якщо два рядки створені в ту саму мілісекунду, сортування недетерміноване:
 *    один і той самий рядок може приїхати двічі або не приїхати взагалі.
 *    Другим ключем завжди беруть щось унікальне — id.
 *    Порівняння кортежів (a, b) < (x, y) у Postgres лексикографічне,
 *    саме те, що потрібно.
 *
 *  ЦІНА KEYSET: не можна «перейти на сторінку 50» — тільки вперед/назад.
 *  Для стрічки, чату й нескінченного скролу це ідеально.
 *  Для адмінки з номерами сторінок — доведеться лишити OFFSET.
 *
 *  ЧОМУ КУРСОР У BASE64:
 *    щоб клієнт не пробував його конструювати руками. Це непрозорий токен:
 *    «віддай мені його назад як є». Сьогодні всередині (createdAt, id),
 *    завтра там буде щось інше — і жоден клієнт не зламається.
 * ═════════════════════════════════════════════════════════════════════════════
 */

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;

    // ⚠️ Курсор прийшов ЗЗОВНІ, тобто це недовірені дані.
    // Розбирати їх без перевірки — це те саме, що довіряти тілу запиту
    // без валідації. Перевіряємо форму явно.
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as Cursor).id !== 'string' ||
      typeof (parsed as Cursor).createdAt !== 'string' ||
      Number.isNaN(Date.parse((parsed as Cursor).createdAt))
    ) {
      throw new Error('bad shape');
    }

    return parsed as Cursor;
  } catch {
    throw new BadRequestException({ error: 'BAD_CURSOR', message: 'Некоректний курсор' });
  }
}
