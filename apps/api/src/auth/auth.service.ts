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

  /**
   * ───────────────────────────────────────────────────────────────────────────
   *  РЕЄСТРАЦІЯ — головний приклад ТРАНЗАКЦІЇ в цьому проєкті.
   *
   *  Створюємо одразу пʼять сутностей: користувача, домівку, членство,
   *  набір кімнат і набір категорій. Якщо впаде посередині — не має лишитись
   *  ні користувача без домівки, ні домівки без власника.
   *
   *  Це і є питання №2 з твого HR-раунду, тільки не про замовлення,
   *  а про реєстрацію: «все або нічого» = atomicity = A в ACID.
   * ───────────────────────────────────────────────────────────────────────────
   */
  async register(dto: RegisterDto) {
    // Хто взагалі має право створювати акаунт — питання №2 в списку шарів
    // обробки запиту (автентифікація/авторизація), і воно вирішується
    // ДО будь-якої роботи з даними.
    this.assertRegistrationAllowed(dto.inviteCode);

    // ⚠️ ХЕШУВАННЯ — ЗА МЕЖАМИ ТРАНЗАКЦІЇ, І ЦЕ НАВМИСНО.
    // bcrypt із cost=10 — це ~100 мс чистого CPU. Тримати транзакцію (а отже
    // конекшн і локи) відкритою всі ці 100 мс — марно палити ресурс пулу.
    // Загальне правило: всередині транзакції — тільки запити до БД.
    // Ні HTTP-викликів, ні важких обчислень, ні відправки листів.
    //
    // Бонус: bcrypt блокує event loop. На великому навантаженні його виносять
    // у worker_threads — Node однопотоковий, і 100 мс CPU це 100 мс, протягом
    // яких не обслуговується НІХТО.
    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      // ⚠️ КРИТИЧНО: усередині транзакції всі запити йдуть через `tx`, а не
      // через `this.prisma`. Якщо десь проскочить this.prisma — той запит
      // піде ПОВЗ транзакцію, у власному конекшні, і закоміситься окремо.
      // Це найпоширеніша й найпідступніша бага при роботі з транзакціями:
      // код виглядає правильним, атомарності немає.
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

      // Дефолтні кімнати. createMany — один INSERT з кількома VALUES,
      // а не N окремих запитів. Різниця на 10 рядках непомітна, на 10 000 —
      // це секунди проти хвилин.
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
    // Якщо email уже зайнятий — Prisma кине P2002 (це SQLSTATE 23505),
    // і AllExceptionsFilter перетворить це на 409.
    // Ми НЕ робимо перевірку «а чи є вже такий email» перед вставкою:
    // між перевіркою і вставкою є вікно, у яке пролізе паралельна реєстрація.
    // Унікальний індекс — єдина справжня гарантія.

    return { user: this.toPublicUser(user), token: await this.signToken(user.id, user.email) };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    // ⚠️ ОДНАКОВА ВІДПОВІДЬ НА «НЕМАЄ ТАКОГО EMAIL» І «НЕВІРНИЙ ПАРОЛЬ».
    // Інакше форма логіну перетворюється на сервіс перевірки, чи зареєстрована
    // людина у твоєму застосунку (user enumeration).
    const invalid = () =>
      new UnauthorizedException({
        error: 'INVALID_CREDENTIALS',
        message: 'Невірна пошта або пароль',
      });

    if (!user) {
      // Порівнюємо з фіктивним хешем, щоб час відповіді не відрізнявся.
      // Без цього «немає користувача» повертається за 2 мс, а «невірний
      // пароль» — за 100 мс, і різницю можна виміряти (timing attack).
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

  /**
   * ───────────────────────────────────────────────────────────────────────────
   *  РЕЖИМ РЕЄСТРАЦІЇ
   *
   *    open   — може зареєструватись будь-хто (так було на старті)
   *    invite — потрібен код зі змінної INVITE_CODE (режим за замовчуванням)
   *    closed — реєстрація вимкнена, акаунти створює тільки адмін
   *
   *  ⚠️ ЧОМУ ЦЕ ВАЖЛИВО ПІСЛЯ ДЕПЛОЮ.
   *  Щойно застосунок опиняється в інтернеті, його знаходять сканери — не
   *  «хакери», а звичайні боти, які цілодобово обходять діапазони адрес.
   *  Відкрита форма реєстрації = чужі акаунти у твоїй базі на 0.5 ГБ.
   *  Свої дані вони не побачать (домівки ізольовані), але місце й ліміти —
   *  спільні.
   *
   *  ⚠️ ЧОМУ timingSafeEqual, А НЕ ===.
   *  Звичайне порівняння рядків завершується на першому відмінному символі,
   *  тому час відповіді залежить від того, скільки символів збіглося. На
   *  тисячах спроб цю різницю можна виміряти й підібрати код посимвольно.
   *  Це timing attack. timingSafeEqual завжди працює однаковий час.
   *
   *  Для домашнього застосунку це, чесно кажучи, надлишково — але це рівно
   *  два рядки, і це та деталь, яку помічають на код-рев'ю.
   * ───────────────────────────────────────────────────────────────────────────
   */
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
      // Помилка конфігурації, а не користувача. Пускати всіх «бо код не
      // заданий» — найгірший можливий фолбек: тиха відмова захисту.
      // Безпечний дефолт завжди означає «заборонити».
      throw new ForbiddenException({
        error: 'REGISTRATION_MISCONFIGURED',
        message: 'Реєстрація тимчасово недоступна',
      });
    }

    const provided = providedCode ?? '';
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);

    // timingSafeEqual вимагає однакової довжини — інакше кидає помилку.
    // Тому довжину перевіряємо окремо (вона й так «витікає», і це не страшно).
    const ok = a.length === b.length && timingSafeEqual(a, b);

    if (!ok) {
      throw new ForbiddenException({
        error: 'INVALID_INVITE_CODE',
        message: 'Невірний код запрошення',
      });
    }
  }

  private signToken(id: string, email: string): Promise<string> {
    // sub (subject) — стандартна назва поля «про кого цей токен».
    // Кладемо мінімум: id та email. Жодних ролей і householdId — вони
    // змінюються, а токен ні (див. коментар у types.ts → AuthUser).
    return this.jwt.signAsync({ sub: id, email });
  }

  /**
   * МАПЕР НА МЕЖІ.
   * У базі є passwordHash. Він НІКОЛИ не має покинути сервер.
   * Якщо повертати prisma-обʼєкт напряму (`return user`), одного дня хтось
   * додасть у таблицю поле з чутливими даними — і воно поїде в JSON саме собою.
   * Явний мапер робить витік неможливим за побудовою.
   */
  private toPublicUser(user: { id: string; email: string; name: string; locale: string }) {
    return { id: user.id, email: user.email, name: user.name, locale: user.locale };
  }
}
