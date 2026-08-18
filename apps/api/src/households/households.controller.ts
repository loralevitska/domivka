import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';

import { HouseholdsService } from './households.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import {
  addMemberSchema,
  createHouseholdSchema,
  updateHouseholdSchema,
  type AddMemberDto,
  type CreateHouseholdDto,
  type UpdateHouseholdDto,
} from './households.dto';
import type { AuthUser } from '../common/types';

@Controller('households')
export class HouseholdsController {
  constructor(private readonly households: HouseholdsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.households.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body(zodBody(createHouseholdSchema)) dto: CreateHouseholdDto) {
    return this.households.create(user.id, dto);
  }

  /**
   * ParseUUIDPipe — маленька, але корисна деталь.
   * Без нього рядок 'абракадабра' поїде в Postgres як uuid і база кине
   * помилку типу → 500. З ним клієнт одразу отримає 400.
   * Правило: невалідний ввід має відсіюватись якнайраніше і з чесним кодом.
   */
  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.households.findOne(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zodBody(updateHouseholdSchema)) dto: UpdateHouseholdDto,
  ) {
    return this.households.update(user.id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.households.remove(user.id, id);
  }

  @Post(':id/members')
  @HttpCode(201)
  addMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zodBody(addMemberSchema)) dto: AddMemberDto,
  ) {
    return this.households.addMember(user.id, id, dto);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) memberUserId: string,
  ) {
    return this.households.removeMember(user.id, id, memberUserId);
  }
}
