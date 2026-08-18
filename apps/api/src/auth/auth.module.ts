import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

/**
 * @Global, бо JwtService потрібен глобальному JwtAuthGuard,
 * який оголошений в AppModule.
 */
@Global()
@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET ?? 'небезпечний-дефолт-тільки-для-локалки',
      // Каст потрібен, бо типи jsonwebtoken описують expiresIn як літеральний
      // union ('7d' | '1h' | …), а зі змінної середовища приходить звичайний
      // string. Це той рідкісний випадок, коли `as` виправданий: значення
      // валідується не типом, а конфігом.
      signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN ?? '7d') as `${number}d` },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [AuthService, JwtAuthGuard],
})
export class AuthModule {}
