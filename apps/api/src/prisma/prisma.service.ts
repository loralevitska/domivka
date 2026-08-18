import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  PrismaService — єдина точка доступу до бази.
 *
 *  Тут три речі, які варто вміти пояснити на співбесіді:
 *   1. життєвий цикл підключення й graceful shutdown;
 *   2. логування запитів (інструмент для полювання на N+1);
 *   3. хелпер для транзакцій із ретраєм на серіалізаційних конфліктах.
 * ─────────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const logQueries = process.env.PRISMA_LOG_QUERIES === 'true';

    super({
      log: logQueries
        ? [{ emit: 'event', level: 'query' }, 'warn', 'error']
        : ['warn', 'error'],
    });

    if (logQueries) {
      // ── ІНСТРУМЕНТ ДЛЯ ВПРАВИ ПРО N+1 ───────────────────────────────────
      // Увімкни PRISMA_LOG_QUERIES=true в .env, відкрий сторінку списку речей
      // і порахуй рядки в консолі. Якщо на одну сторінку летить 100+ запитів —
      // це N+1, і його видно тільки так: у SQL він не «повільний запит»,
      // він «сто швидких запитів».
      //
      // Правило, яке варто озвучувати: «кількість запитів на ендпойнт має бути
      // константою, а не залежати від кількості рядків у відповіді».
      // Каст потрібен, бо типи $on залежать від того, що передали в `log`,
      // а ми формуємо конфіг динамічно (за змінною середовища). TS не може
      // це вивести — тому звужуємо вручну, і це чесніше за @ts-ignore.
      (this as unknown as {
        $on: (event: 'query', callback: (event: Prisma.QueryEvent) => void) => void;
      }).$on('query', (event) => {
        this.logger.debug(`[${event.duration}ms] ${event.query}`);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  /**
   * GRACEFUL SHUTDOWN.
   *
   * Прийшов SIGTERM → Nest викликає onModuleDestroy → ми акуратно закриваємо
   * пул конекшнів. Без цього при кожному деплої лишаються «підвислі» зʼєднання,
   * а Postgres має обмежену їх кількість (за замовчуванням 100).
   *
   * Повний правильний порядок зупинки:
   *   1. перестати приймати нові зʼєднання
   *   2. дочекатись поточних запитів (з таймаутом!)
   *   3. закрити пул БД, черги, зовнішні клієнти
   *   4. вийти
   * Пункти 1–2 бере на себе Nest (app.enableShutdownHooks + app.close()),
   * пункт 3 — цей метод.
   */
  async onModuleDestroy(): Promise<void> {
    this.logger.log('Закриваю зʼєднання з базою…');
    await this.$disconnect();
  }

  /**
   * Транзакція з ретраєм на конфліктах серіалізації.
   *
   * Потрібна тільки там, де ми свідомо піднімаємо рівень ізоляції до
   * SERIALIZABLE. Postgres на цьому рівні не блокує, а падає з помилкою
   * 40001 («could not serialize access») — і застосунок ЗОБОВʼЯЗАНИЙ
   * повторити транзакцію. Якщо цього не зробити, користувач побачить 500
   * на рівному місці.
   *
   * 40P01 — deadlock. Теж має сенс ретраїти: Postgres уже вбив одну з
   * транзакцій, повторна спроба зазвичай проходить.
   *
   * ⚠️ Ретрай безпечний ЛИШЕ якщо операція ідемпотентна або повністю
   * відкочується. Тут — друге: транзакція відкотилась цілком, повторюємо з нуля.
   */
  async transactionWithRetry<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options: { maxAttempts?: number; isolationLevel?: Prisma.TransactionIsolationLevel } = {},
  ): Promise<T> {
    const maxAttempts = options.maxAttempts ?? 3;
    const retryableCodes = new Set(['40001', '40P01']);

    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await this.$transaction(fn, {
          isolationLevel: options.isolationLevel,
          // Транзакції мають бути КОРОТКИМИ. Довга транзакція тримає локи
          // і не дає autovacuum прибрати мертві рядки → таблиця роздувається.
          maxWait: 5_000,
          timeout: 10_000,
        });
      } catch (error) {
        lastError = error;

        const code =
          error instanceof Prisma.PrismaClientKnownRequestError
            ? (error.meta?.['code'] as string | undefined) ?? error.code
            : undefined;

        if (!code || !retryableCodes.has(code) || attempt === maxAttempts) {
          throw error;
        }

        // Експоненційний backoff із джитером.
        // Джитер обовʼязковий: без нього всі клієнти, що впали одночасно,
        // ретраять теж одночасно і створюють другу хвилю навантаження.
        const backoffMs = 2 ** attempt * 10 + Math.random() * 20;
        this.logger.warn(
          `Конфлікт транзакції (${code}), спроба ${attempt}/${maxAttempts}, чекаю ${Math.round(backoffMs)}мс`,
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    throw lastError;
  }
}
