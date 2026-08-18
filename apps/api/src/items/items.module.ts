import { Module } from '@nestjs/common';

import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';
import { LocationsModule } from '../locations/locations.module';

@Module({
  imports: [LocationsModule], // потрібен getPath() для «хлібних крихт»
  controllers: [ItemsController],
  providers: [ItemsService],
  exports: [ItemsService],
})
export class ItemsModule {}
