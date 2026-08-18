import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';

import { LocationsService } from './locations.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import {
  createLocationSchema,
  updateLocationSchema,
  type CreateLocationDto,
  type UpdateLocationDto,
} from './locations.dto';
import type { AuthUser } from '../common/types';

@Controller('households/:householdId/locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  tree(@CurrentUser() user: AuthUser, @Param('householdId', ParseUUIDPipe) householdId: string) {
    return this.locations.tree(user.id, householdId);
  }

  @Get(':locationId')
  contents(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('locationId', ParseUUIDPipe) locationId: string,
  ) {
    return this.locations.contents(user.id, householdId, locationId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Body(zodBody(createLocationSchema)) dto: CreateLocationDto,
  ) {
    return this.locations.create(user.id, householdId, dto);
  }

  @Patch(':locationId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('locationId', ParseUUIDPipe) locationId: string,
    @Body(zodBody(updateLocationSchema)) dto: UpdateLocationDto,
  ) {
    return this.locations.update(user.id, householdId, locationId, dto);
  }

  @Delete(':locationId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('locationId', ParseUUIDPipe) locationId: string,
  ) {
    return this.locations.remove(user.id, householdId, locationId);
  }
}
