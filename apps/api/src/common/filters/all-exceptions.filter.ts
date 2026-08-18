import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ЄДИНИЙ ОБРОБНИК ПОМИЛОК
 *
 *  Замість try/catch у кожному контролері — одне місце, яке перетворює
 *  будь-яку помилку на коректний HTTP-код і структуроване тіло.
 *
 *  ЧОМУ ЦЕ ВАЖЛИВО НА СПІВБЕСІДІ:
 *  «яким кодом відповісти» — питання не про естетику. 500 означає «зламався
 *  сервер» і провокує клієнта ретраїти; 409 означає «конфлікт, ретрай не
 *  допоможе, вирішуй». Якщо всі помилки віддавати як 500, моніторинг
 *  захлинеться хибними алертами, а клієнти влаштують шторм ретраїв.
 *
 *  МАПА КОДІВ, ЯКУ ВАРТО ЗНАТИ НАПАМʼЯТЬ:
 *    400 — синтаксично невалідний запит (не той JSON, не той тип)
 *    401 — я не знаю, хто ти          ← не автентифікований
 *    403 — я знаю, хто ти, і тобі не можна ← не авторизований
 *    404 — немає такого (або є, але тобі не показуємо — див. нижче)
 *    409 — конфлікт стану: дубль, версія застаріла, залишок вичерпано
 *    422 — тіло валідне, але порушує бізнес-правило
 *    429 — забагато запитів
 *    500 — ми зламались
 *    503 — тимчасово недоступні (БД лежить), клієнту МОЖНА ретраїти
 * ─────────────────────────────────────────────────────────────────────────────
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    const { status, body } = this.toHttpResponse(exception);

    // Логуємо ПОВНУ помилку на сервері, а назовні віддаємо тільки безпечне.
    // Стектрейс і назви таблиць у відповіді клієнту — це подарунок
    // для того, хто шукає, як тебе зламати.
    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} → ${status} [${request.requestId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.warn(`${request.method} ${request.url} → ${status} [${request.requestId}]`);
    }

    response.status(status).json({
      ...body,
      requestId: request.requestId,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }

  private toHttpResponse(exception: unknown): {
    status: number;
    body: Record<string, unknown>;
  } {
    // ── 1. Наші власні HttpException (BadRequest, NotFound, Conflict…) ──────
    if (exception instanceof HttpException) {
      const payload = exception.getResponse();
      return {
        status: exception.getStatus(),
        body: typeof payload === 'string' ? { message: payload } : (payload as Record<string, unknown>),
      };
    }

    // ── 2. Відомі помилки Prisma ────────────────────────────────────────────
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.fromPrisma(exception);
    }

    // Помилка валідації на рівні Prisma (не той тип аргументу) — це наш баг,
    // а не проблема клієнта. 500.
    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        body: { error: 'INTERNAL', message: 'Внутрішня помилка запиту до бази' },
      };
    }

    // Не можемо достукатись до БД — це 503, а не 500.
    // Різниця практична: 503 каже клієнту «спробуй пізніше», а балансувальнику —
    // «виведи цей інстанс з ротації».
    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        body: { error: 'DB_UNAVAILABLE', message: 'База даних тимчасово недоступна' },
      };
    }

    // ── 3. Усе інше — програмерська помилка ────────────────────────────────
    // Операційні помилки (БД лежить, невалідний ввід) обробляємо.
    // Програмерські (TypeError, undefined is not a function) означають, що
    // стан процесу невідомий: логуємо й віддаємо 500 без подробиць.
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { error: 'INTERNAL', message: 'Внутрішня помилка сервера' },
    };
  }

  private fromPrisma(error: Prisma.PrismaClientKnownRequestError): {
    status: number;
    body: Record<string, unknown>;
  } {
    switch (error.code) {
      /**
       * P2002 — порушено унікальний констрейнт (у Postgres це SQLSTATE 23505).
       *
       * ⚠️ ЦЕ КЛЮЧОВИЙ КЕЙС ДЛЯ РОЗУМІННЯ ГОНОК.
       * Патерн «спочатку SELECT, чи існує, потім INSERT» НЕ ПРАЦЮЄ: між
       * перевіркою і вставкою є вікно, у яке пролізе паралельний запит.
       * Єдине місце, де унікальність можна гарантувати, — сама база.
       * Тому правильний патерн такий:
       *     намагаємось вставити → ловимо 23505 → віддаємо 409
       * Це не «обробка виключної ситуації», це штатний шлях виконання.
       */
      case 'P2002': {
        const target = (error.meta?.['target'] as string[] | undefined)?.join(', ');
        return {
          status: HttpStatus.CONFLICT,
          body: {
            error: 'ALREADY_EXISTS',
            message: 'Такий запис уже існує',
            field: target ?? null,
          },
        };
      }

      // P2025 — запис для update/delete не знайдено.
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          body: { error: 'NOT_FOUND', message: 'Запис не знайдено' },
        };

      // P2003 — порушено зовнішній ключ. Клієнт послався на те, чого немає
      // (або намагається видалити те, на що є посилання).
      case 'P2003':
        return {
          status: HttpStatus.CONFLICT,
          body: {
            error: 'FOREIGN_KEY_VIOLATION',
            message: 'Посилання на неіснуючий або зайнятий запис',
          },
        };

      // P2000 — значення довше за колонку. Це проґавила валідація на вході.
      case 'P2000':
        return {
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          body: { error: 'VALUE_TOO_LONG', message: 'Значення задовге для цього поля' },
        };

      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          body: { error: 'DB_ERROR', message: 'Помилка бази даних', code: error.code },
        };
    }
  }
}
