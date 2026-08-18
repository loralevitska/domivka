import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Role } from '../common/types';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  АВТОРИЗАЦІЯ НА РІВНІ ОБʼЄКТА (object-level authorization)
 *
 *  Це вразливість №1 у списку OWASP Top 10 — «Broken Access Control».
 *  І ламається вона майже завжди однаково:
 *
 *      ❌ НЕПРАВИЛЬНО:
 *         const item = await prisma.item.findUnique({ where: { id } });
 *         if (!item) throw new NotFoundException();
 *         return item;
 *         // Роль перевірили (юзер залогінений), а ВЛАСНИКА — ні.
 *         // Підставив чужий id у URL → побачив чужі дані.
 *
 *      ✅ ПРАВИЛЬНО:
 *         кожен запит скоупиться домівкою, до якої користувач має доступ:
 *         where: { id, householdId: { in: доступніДомівки } }
 *
 *  Ключова ідея цього сервісу: перевірка доступу — НЕ рядок if у контролері,
 *  а обовʼязковий крок, через який проходить кожен запит до даних.
 *  Забути його неможливо, бо без householdId сервіси просто не працюють.
 *
 *  ── ЧОМУ 404, А НЕ 403 ──────────────────────────────────────────────────────
 *  Якщо на чужий ресурс відповідати 403, ти підтверджуєш, що він існує.
 *  Перебором id можна дізнатись, скільки в системі домівок і які саме.
 *  Тому: «не твоє» = «не існує» = 404. 403 лишаємо для випадку, коли доступ
 *  є, але прав не вистачає (учасник намагається зробити те, що може власник).
 * ═════════════════════════════════════════════════════════════════════════════
 */
@Injectable()
export class HouseholdAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Перевіряє, що користувач має доступ до домівки, і повертає його роль.
   * Кидає 404, якщо доступу немає.
   */
  async requireAccess(userId: string, householdId: string): Promise<Role> {
    const membership = await this.prisma.membership.findUnique({
      // Складений унікальний ключ → Prisma дає точковий запит по індексу.
      where: { userId_householdId: { userId, householdId } },
      select: { role: true },
    });

    if (!membership) {
      throw new NotFoundException({
        error: 'NOT_FOUND',
        message: 'Домівку не знайдено',
      });
    }

    return membership.role as Role;
  }

  /** Дії, доступні лише власнику: видалити домівку, керувати учасниками. */
  async requireOwner(userId: string, householdId: string): Promise<void> {
    const role = await this.requireAccess(userId, householdId);
    if (role !== 'owner') {
      // Ось ТУТ 403 доречний: користувач має доступ до домівки й знає про її
      // існування, просто конкретна дія йому не дозволена.
      throw new ForbiddenException({
        error: 'FORBIDDEN',
        message: 'Цю дію може виконати лише власник домівки',
      });
    }
  }

  /** Усі домівки користувача — для дашборда й перемикача. */
  async listAccessibleIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { userId },
      select: { householdId: true },
    });
    return memberships.map((m) => m.householdId);
  }
}
