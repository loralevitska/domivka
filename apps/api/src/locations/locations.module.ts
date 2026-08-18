import { Module } from '@nestjs/common';

import { LocationsController } from './locations.controller';
import { LocationsService } from './locations.service';

@Module({
  controllers: [LocationsController],
  providers: [LocationsService],
  // Експортуємо, бо getPath()/subtreeIds() потрібні модулям items і search.
  exports: [LocationsService],
})
export class LocationsModule {}
