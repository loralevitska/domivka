import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Позначає ендпойнт як публічний (без токена).
 *
 * Логіка навмисно перевернута: за замовчуванням закрито ВСЕ (глобальний
 * JwtAuthGuard в app.module.ts), а відкривається точково цим декоратором.
 *
 * Так безпечніше: забути ЗАКРИТИ неможливо — щоб відкрити, треба написати
 * @Public() явно, і це видно на код-рев'ю.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
