import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { timingSafeEqual } from 'node:crypto';

import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto, RegisterDto, UpdateMeDto } from './auth.dto';
import { DEFAULT_CATEGORIES, DEFAULT_LOCATIONS } from '../households/household.defaults';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    this.assertRegistrationAllowed(dto.inviteCode);

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          name: dto.name,
          locale: dto.locale,
        },
      });

      const household = await tx.household.create({
        data: { name: dto.householdName, ownerId: created.id },
      });

      await tx.membership.create({
        data: { userId: created.id, householdId: household.id, role: 'owner' },
      });

      await tx.category.createMany({
        data: DEFAULT_CATEGORIES.map((category, index) => ({
          householdId: household.id,
          name: category.name,
          slug: category.slug,
          icon: category.icon,
          sortOrder: index,
        })),
      });

      for (const [index, room] of DEFAULT_LOCATIONS.entries()) {
        await tx.location.create({
          data: {
            householdId: household.id,
            name: room.name,
            kind: 'room',
            icon: room.icon,
            sortOrder: index,
          },
        });
      }

      await tx.shoppingList.create({
        data: { householdId: household.id, name: 'Список покупок' },
      });

      return created;
    });

    return { user: this.toPublicUser(user), token: await this.signToken(user.id, user.email) };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    const invalid = () =>
      new UnauthorizedException({
        error: 'INVALID_CREDENTIALS',
        message: 'Невірна пошта або пароль',
      });

    if (!user) {
      await bcrypt.compare(dto.password, '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
      throw invalid();
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw invalid();

    return { user: this.toPublicUser(user), token: await this.signToken(user.id, user.email) };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: {
          include: { household: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    return {
      ...this.toPublicUser(user),
      households: user.memberships.map((m) => ({
        id: m.household.id,
        name: m.household.name,
        role: m.role,
      })),
    };
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    const user = await this.prisma.user.update({ where: { id: userId }, data: dto });
    return this.toPublicUser(user);
  }

  private assertRegistrationAllowed(providedCode: string | undefined): void {
    const mode = (process.env.REGISTRATION_MODE ?? 'invite') as 'open' | 'invite' | 'closed';

    if (mode === 'open') return;

    if (mode === 'closed') {
      throw new ForbiddenException({
        error: 'REGISTRATION_CLOSED',
        message: 'Реєстрація закрита. Попросіть власника домівки додати вас за поштою.',
      });
    }

    const expected = process.env.INVITE_CODE ?? '';

    if (!expected) {
      throw new ForbiddenException({
        error: 'REGISTRATION_MISCONFIGURED',
        message: 'Реєстрація тимчасово недоступна',
      });
    }

    const provided = providedCode ?? '';
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);

    const ok = a.length === b.length && timingSafeEqual(a, b);

    if (!ok) {
      throw new ForbiddenException({
        error: 'INVALID_INVITE_CODE',
        message: 'Невірний код запрошення',
      });
    }
  }

  private signToken(id: string, email: string): Promise<string> {
    return this.jwt.signAsync({ sub: id, email });
  }

  private toPublicUser(user: { id: string; email: string; name: string; locale: string }) {
    return { id: user.id, email: user.email, name: user.name, locale: user.locale };
  }
}
