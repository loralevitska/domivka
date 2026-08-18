import { Global, Module } from '@nestjs/common';

import { HouseholdsController } from './households.controller';
import { HouseholdsService } from './households.service';
import { HouseholdAccessService } from './household-access.service';

/**
 * HouseholdAccessService потрібен майже всім модулям (речі, локації,
 * категорії, пошук, список покупок), тому модуль глобальний.
 *
 * Це свідомий виняток із правила «бізнес-модулі не роблять глобальними»:
 * перевірка доступу — наскрізна інфраструктурна річ, як логер.
 */
@Global()
@Module({
  controllers: [HouseholdsController],
  providers: [HouseholdsService, HouseholdAccessService],
  exports: [HouseholdAccessService],
})
export class HouseholdsModule {}
