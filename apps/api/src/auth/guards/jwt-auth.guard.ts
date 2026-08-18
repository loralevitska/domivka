import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthUser } from '../../common/types';

export const AUTH_COOKIE_NAME = 'domivka_token';

interface JwtPayload {
  sub: string;
  email: string;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  АУТЕНТИФІКАЦІЯ: хто ти?
 *
 *  Важливо не плутати два слова, які на співбесіді перевіряють окремо:
 *    • автентифікація (401) — ХТО ти. Цим займається цей гард.
 *    • авторизація    (403/404) — ЩО тобі можна. Цим займається
 *      HouseholdAccessService, і це зовсім інша перевірка.
 *
 *  ЧОМУ ТОКЕН У КУЦІ, А НЕ В localStorage:
 *    localStorage читає будь-який JS на сторінці → один XSS = вкрадений токен.
 *    httpOnly-куку JS не бачить взагалі.
 *    Ціна: куку браузер шле автоматично → зʼявляється ризик CSRF, який
 *    закривається SameSite=Lax (див. auth.controller.ts).
 *
 *  ЧОМУ JWT, А НЕ СЕСІЯ В БАЗІ — і в чому підступ:
 *    JWT stateless: не треба ходити в БД на кожен запит. Але його НЕ МОЖНА
 *    відкликати — видалила користувача, а токен ще тиждень валідний.
 *    Компроміс з реального життя: короткий access (10–15 хв) + refresh-токен
 *    у БД з ротацією. Тут для навчального проєкту — простий довгий токен,
 *    і це свідомий трейд-оф, який варто вміти назвати вголос.
 * ─────────────────────────────────────────────────────────────────────────────
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException({ error: 'UNAUTHENTICATED', message: 'Потрібен вхід' });
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      request.user = { id: payload.sub, email: payload.email };
      return true;
    } catch {
      // Не розрізняємо «підпис невірний» і «токен протух» у відповіді клієнту:
      // подробиці помилки автентифікації — це підказка для того, хто підбирає.
      throw new UnauthorizedException({
        error: 'UNAUTHENTICATED',
        message: 'Сесія недійсна або завершилась',
      });
    }
  }

  private extractToken(request: Request): string | null {
    // 1) кука — основний шлях для браузера
    const fromCookie = (request.cookies as Record<string, string> | undefined)?.[AUTH_COOKIE_NAME];
    if (fromCookie) return fromCookie;

    // 2) Authorization: Bearer — для скриптів, тестів і race-test.ts,
    //    які не тримають кукиджар
    const header = request.header('authorization');
    if (header?.startsWith('Bearer ')) return header.slice(7);

    return null;
  }
}
