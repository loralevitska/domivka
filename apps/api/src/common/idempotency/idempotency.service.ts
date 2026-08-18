import { ConflictException, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

import { PrismaService } from '../../prisma/prisma.service';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ІДЕМПОТЕНТНІСТЬ
 *
 *  ЩО ЦЕ ТАКОЮ МОВОЮ, ЯКОЮ ЦЕ ГОВОРЯТЬ НА СПІВБЕСІДІ:
 *  операція ідемпотентна, якщо виконати її двічі — те саме, що один раз.
 *
 *  GET, PUT і DELETE ідемпотентні за визначенням. POST — НІ: два POST
 *  створять два записи. Саме тому для POST потрібен окремий механізм.
 *
 *  ── КОЛИ ЦЕ РЯТУЄ ────────────────────────────────────────────────────────
 *   • користувач двічі тицьнув «додати в список» (метро, лаг, нетерпіння);
 *   • мобільний клієнт відправив запит, отримав таймаут і ретраїть —
 *     хоча сервер УСПІШНО все зробив, просто відповідь не доїхала;
 *   • вебхук від Stripe прийшов двічі (Stripe гарантує at-least-once,
 *     а не exactly-once — дублі це норма, а не аварія);
 *   • черга віддала повідомлення вдруге (BullMQ, SQS — теж at-least-once).
 *
 *  ── ЯК ЦЕ ПРАЦЮЄ ─────────────────────────────────────────────────────────
 *   1. клієнт генерує UUID і шле в заголовку `Idempotency-Key`;
 *   2. сервер намагається ВСТАВИТИ рядок із цим ключем;
 *   3. вставка пройшла → ми перші, виконуємо операцію й зберігаємо відповідь;
 *   4. вставка впала з 23505 → хтось був перший:
 *        • та сама відповідь уже збережена → віддаємо її, нічого не виконуючи;
 *        • ще обробляється → 409, хай клієнт спробує пізніше;
 *        • ключ той самий, а тіло ІНШЕ → 422 (клієнт переплутав ключі).
 *
 *  ⚠️ КЛЮЧОВА ІДЕЯ, ЯКУ ВАРТО ОЗВУЧИТИ ВГОЛОС:
 *  захист тут дає не `if (вже є) { ... }`, а УНІКАЛЬНИЙ ІНДЕКС у БД.
 *  Перевірка в коді має вікно гонки; унікальний індекс — ні. Ми свідомо
 *  використовуємо помилку 23505 як штатний шлях виконання.
 *
 *  Точно так само влаштована ідемпотентність у Stripe.
 * ═════════════════════════════════════════════════════════════════════════════
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly prisma: PrismaService) {}

  async run<T>(params: {
    userId: string;
    key: string | undefined;
    endpoint: string;
    payload: unknown;
    handler: () => Promise<T>;
  }): Promise<T> {
    const { userId, key, endpoint, payload, handler } = params;

    // Ключ не обовʼязковий. Якщо клієнт його не надіслав — працюємо як
    // звичайно. Це компроміс сумісності: змушувати всіх клієнтів одразу
    // слати ключ означає зламати старі версії мобільного застосунку.
    if (!key) return handler();

    const requestHash = createHash('sha256').update(JSON.stringify(payload ?? {})).digest('hex');

    try {
      await this.prisma.idempotencyKey.create({
        data: {
          userId,
          key,
          endpoint,
          requestHash,
          responseStatus: 0, // 0 = «в роботі», ще немає результату
          responseBody: {},
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' // 23505 — унікальний констрейнт
      ) {
        return this.handleDuplicate<T>(userId, key, requestHash);
      }
      throw error;
    }

    // Ми перші — виконуємо операцію.
    try {
      const result = await handler();

      await this.prisma.idempotencyKey.update({
        where: { userId_key: { userId, key } },
        data: {
          responseStatus: 200,
          responseBody: result as Prisma.InputJsonValue,
        },
      });

      return result;
    } catch (error) {
      // ⚠️ ВАЖЛИВО: якщо операція впала, ключ треба ЗВІЛЬНИТИ.
      // Інакше клієнт з тим самим ключем ніколи не зможе повторити спробу —
      // ми назавжди запамʼятали «цей ключ уже брали», хоча нічого не сталося.
      await this.prisma.idempotencyKey
        .delete({ where: { userId_key: { userId, key } } })
        .catch(() => undefined);
      throw error;
    }
  }

  private async handleDuplicate<T>(userId: string, key: string, requestHash: string): Promise<T> {
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { userId_key: { userId, key } },
    });

    // Гонка гонки: рядок міг зникнути між помилкою вставки й цим читанням
    // (паралельний запит упав і видалив ключ). Рідко, але можливо.
    if (!existing) {
      throw new ConflictException({
        error: 'IDEMPOTENCY_RACE',
        message: 'Запит обробляється, спробуйте ще раз',
      });
    }

    // Той самий ключ, але інше тіло — це помилка клієнта, і мовчати про неї
    // не можна. Якби ми віддали стару відповідь, клієнт вирішив би, що
    // виконано нову операцію.
    if (existing.requestHash !== requestHash) {
      throw new UnprocessableEntityException({
        error: 'IDEMPOTENCY_KEY_REUSED',
        message: 'Цей Idempotency-Key уже використано з іншими даними',
      });
    }

    if (existing.responseStatus === 0) {
      // Перший запит ще в роботі. Правильна відповідь — 409 і «спробуй пізніше».
      // Альтернатива — почекати й віддати результат, але тоді ми тримаємо
      // конекшн і ризикуємо таймаутом.
      throw new ConflictException({
        error: 'IDEMPOTENCY_IN_PROGRESS',
        message: 'Такий самий запит зараз обробляється',
      });
    }

    this.logger.log(`Ідемпотентний повтор ${key} — віддаю збережену відповідь`);
    return existing.responseBody as T;
  }

  /**
   * Прибирання старих ключів.
   *
   * Таблиця idempotency_keys росте вічно, якщо її не чистити. У проді це
   * робить нічний крон або партиціонування за датою.
   *
   * ⚠️ Крон у процесі застосунку ламається, коли інстансів кілька: усі
   * прокинуться о 03:00 і почнуть чистити одночасно. Рішення: advisory-лок
   * у Postgres, зовнішній шедулер або окремий воркер.
   * (Роадмапа: docs/ROADMAP.md)
   */
  async cleanup(olderThanHours = 24): Promise<number> {
    const threshold = new Date(Date.now() - olderThanHours * 60 * 60 * 1000);
    const result = await this.prisma.idempotencyKey.deleteMany({
      where: { createdAt: { lt: threshold } },
    });
    return result.count;
  }
}
