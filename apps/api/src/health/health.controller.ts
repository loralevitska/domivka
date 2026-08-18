import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../auth/decorators/public.decorator';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  HEALTH CHECKS — і чому їх ДВА, а не один
 *
 *  /health/live  (liveness)  — «процес живий». Якщо цей ендпойнт не відповідає,
 *                              оркестратор ПЕРЕЗАПУСКАЄ контейнер.
 *                              Тому сюди НЕ можна класти перевірку БД:
 *                              база лягла → перезапуск застосунку → база все
 *                              ще лежить → нескінченний цикл перезапусків.
 *
 *  /health/ready (readiness) — «готовий приймати трафік». Якщо не відповідає,
 *                              інстанс ПРИБИРАЮТЬ З БАЛАНСУВАЛЬНИКА, але
 *                              не вбивають. Ось тут перевірка БД доречна.
 *
 *  Плутанина між цими двома — типова причина каскадних падінь у проді:
 *  одна повільна база кладе весь кластер через нескінченні рестарти.
 * ─────────────────────────────────────────────────────────────────────────────
 */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('live')
  live() {
    return { status: 'ok', uptime: Math.round(process.uptime()) };
  }

  @Public()
  @Get('ready')
  async ready() {
    try {
      // Найдешевший можливий запит. Мета — переконатись, що конекшн живий,
      // а не навантажити базу перевірками.
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({
        error: 'DB_UNAVAILABLE',
        message: 'База даних недоступна',
      });
    }
  }
}
