import { Global, Module } from '@nestjs/common';

import { HouseholdsController } from './households.controller';
import { HouseholdsService } from './households.service';
import { HouseholdAccessService } from './household-access.service';

@Global()
@Module({
  controllers: [HouseholdsController],
  providers: [HouseholdsService, HouseholdAccessService],
  exports: [HouseholdAccessService],
})
export class HouseholdsModule {}
