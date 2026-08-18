import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { HouseholdsModule } from './households/households.module';
import { LocationsModule } from './locations/locations.module';
import { CategoriesModule } from './categories/categories.module';
import { ItemsModule } from './items/items.module';
import { ShoppingListModule } from './shopping-list/shopping-list.module';
import { SearchModule } from './search/search.module';
import { UploadsModule } from './uploads/uploads.module';
import { HealthModule } from './health/health.module';

/**
 * Кореневий модуль. Тут тільки склад — жодної логіки.
 *
 * Два глобальні гарди навмисно оголошені саме тут, а не розвішані по
 * контролерах:
 *
 *  1. ThrottlerGuard — rate limiting. Ліміт за замовчуванням застосовується
 *     до ВСЬОГО, і окремі ендпойнти лише посилюють його (@Throttle на логіні).
 *     Принцип «безпечно за замовчуванням»: забути повісити захист неможливо,
 *     бо його треба знімати явно.
 *
 *  2. JwtAuthGuard — автентифікація. Так само: закрито все, а публічні
 *     ендпойнти позначаються декоратором @Public(). Якщо зробити навпаки
 *     (закривати вручну), рано чи пізно хтось додасть ендпойнт і забуде гард —
 *     і це буде витік даних, а не незручність.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
    }),

    // Rate limiting. Ключ — IP (за замовчуванням).
    // ⚠️ На проді за реверс-проксі треба довіряти X-Forwarded-For, інакше всі
    // запити прийдуть з одного IP балансувальника і ліміт зачепить усіх разом.
    // А ще краще — ключувати за userId, бо IP спільний для цілого офісу чи NAT.
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 1000, limit: 20 },   // сплеск: 20 запитів за секунду
      { name: 'long', ttl: 60_000, limit: 300 }, // стеля: 300 за хвилину
    ]),

    PrismaModule,
    StorageModule,
    IdempotencyModule,
    AuthModule,
    HouseholdsModule,
    LocationsModule,
    CategoriesModule,
    ItemsModule,
    ShoppingListModule,
    SearchModule,
    UploadsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
