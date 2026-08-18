import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * @Global() — щоб не імпортувати PrismaModule у кожен модуль окремо.
 * Виправдано саме для інфраструктурних речей (БД, конфіг, логер).
 * Робити глобальними бізнес-модулі — погана ідея: зникає видимість
 * залежностей і модулі перестають бути замінними.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
