import { Body, Controller, Get, HttpCode, Patch, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import { AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { AUTH_COOKIE_NAME } from './guards/jwt-auth.guard';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import { loginSchema, registerSchema, updateMeSchema, type LoginDto, type RegisterDto, type UpdateMeDto } from './auth.dto';
import type { AuthUser } from '../common/types';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /**
   * Публічний конфіг для фронта: чи показувати форму реєстрації і чи питати
   * інвайт-код.
   *
   * ⚠️ Тут навмисно віддається ЛИШЕ режим, без самого коду. Усе, що потрапляє
   * в цей ендпойнт, стає публічним назавжди — тому в такі «конфіги для
   * клієнта» регулярно зливають те, що не мали. Правило просте: у публічний
   * конфіг іде тільки те, що можна написати на білборді.
   */
  @Public()
  @Get('config')
  config() {
    return { registrationMode: process.env.REGISTRATION_MODE ?? 'invite' };
  }

  @Public()
  // Реєстрація — теж мішень для ботів: вони створюють акаунти пачками.
  // 5 спроб на хвилину з однієї адреси більш ніж достатньо для живої людини.
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  @Post('register')
  // 201 Created — саме той код, який має віддавати створення ресурсу.
  // Nest ставить його для POST автоматично.
  async register(@Body(zodBody(registerSchema)) dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const { user, token } = await this.auth.register(dto);
    this.setAuthCookie(res, token);
    return { user, token };
  }

  /**
   * ЖОРСТКІШИЙ RATE LIMIT САМЕ НА ЛОГІН.
   *
   * Глобальний ліміт (300/хв) захищає від DoS, але не від перебору паролів:
   * 300 спроб за хвилину — це чудова швидкість для брутфорсу.
   * Тут 5 спроб за хвилину.
   *
   * Чого тут НЕ вистачає для справжнього продакшену (варто вміти назвати):
   *  • ліміт ще й за email, а не тільки за IP — інакше ботнет обходить IP-ліміт;
   *  • прогресивна затримка або блокування акаунта після N спроб;
   *  • captcha після кількох невдач.
   */
  @Public()
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  @Post('login')
  @HttpCode(200) // логін нічого не створює → 200, а не 201
  async login(@Body(zodBody(loginSchema)) dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { user, token } = await this.auth.login(dto);
    this.setAuthCookie(res, token);
    return { user, token };
  }

  @Post('logout')
  @HttpCode(204) // 204 No Content — успіх, тіла відповіді немає
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
    // ⚠️ ЧЕСНО ПРО ОБМЕЖЕННЯ: ми стерли куку в браузері, але сам JWT
    // лишається валідним до закінчення строку. Якщо хтось устиг його
    // скопіювати — logout йому не завадить.
    // Це фундаментальна властивість stateless-токенів. Рішення: тримати
    // список відкликаних токенів (і втратити stateless) або робити access
    // коротким (10–15 хв) + refresh у БД, який можна відкликати.
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body(zodBody(updateMeSchema)) dto: UpdateMeDto) {
    return this.auth.updateMe(user.id, dto);
  }

  private setAuthCookie(res: Response, token: string): void {
    res.cookie(AUTH_COOKIE_NAME, token, {
      // JS на сторінці не бачить цю куку → XSS не вкраде токен.
      httpOnly: true,

      // Lax: кука шлеться при звичайній навігації, але НЕ при крос-сайтовому
      // POST з чужої сторінки. Це і є базовий захист від CSRF.
      // Strict був би ще суворішим, але тоді перехід із зовнішнього посилання
      // виглядав би як «вас розлогінило».
      sameSite: 'lax',

      // Тільки по HTTPS — але на localhost https немає, тому вмикаємо
      // за NODE_ENV. Забути це в проді = токен їде відкритим текстом.
      secure: process.env.NODE_ENV === 'production',

      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 днів
    });
  }
}
