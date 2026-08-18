import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '../../common/types';

/**
 * @CurrentUser() user: AuthUser
 *
 * Дістає користувача, якого поклав у request гард JwtAuthGuard.
 * Сенс декоратора — прибрати з контролерів звертання до сирого request
 * і зробити залежність від автентифікації явною в сигнатурі методу.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();

    if (!request.user) {
      // Сюди не має потрапляти нічого: гард відпрацьовує раніше.
      // Але якщо колись хтось повісить @CurrentUser() на @Public()-ендпойнт,
      // краще впасти голосно тут, ніж отримати undefined у бізнес-логіці.
      throw new Error('@CurrentUser використано на ендпойнті без автентифікації');
    }

    return request.user;
  },
);
