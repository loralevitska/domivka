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

  @Public()
  @Get('config')
  config() {
    return { registrationMode: process.env.REGISTRATION_MODE ?? 'invite' };
  }

  @Public()
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  @Post('register')
  async register(@Body(zodBody(registerSchema)) dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const { user, token } = await this.auth.register(dto);
    this.setAuthCookie(res, token);
    return { user, token };
  }

  @Public()
  @Throttle({ short: { ttl: 60_000, limit: 5 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body(zodBody(loginSchema)) dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const { user, token } = await this.auth.login(dto);
    this.setAuthCookie(res, token);
    return { user, token };
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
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
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
}
