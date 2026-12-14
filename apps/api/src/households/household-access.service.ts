import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Role } from '../common/types';

@Injectable()
export class HouseholdAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async requireAccess(userId: string, householdId: string): Promise<Role> {
    const membership = await this.prisma.membership.findUnique({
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

  async requireOwner(userId: string, householdId: string): Promise<void> {
    const role = await this.requireAccess(userId, householdId);
    if (role !== 'owner') {
      throw new ForbiddenException({
        error: 'FORBIDDEN',
        message: 'Цю дію може виконати лише власник домівки',
      });
    }
  }

  async listAccessibleIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { userId },
      select: { householdId: true },
    });
    return memberships.map((m) => m.householdId);
  }
}
