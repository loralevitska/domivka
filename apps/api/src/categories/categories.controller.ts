import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';

import { CategoriesService } from './categories.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import {
  createCategorySchema,
  updateCategorySchema,
  type CreateCategoryDto,
  type UpdateCategoryDto,
} from './categories.dto';
import type { AuthUser } from '../common/types';

@Controller('households/:householdId/categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Param('householdId', ParseUUIDPipe) householdId: string) {
    return this.categories.list(user.id, householdId);
  }

  @Get(':categoryId')
  contents(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.categories.contents(user.id, householdId, categoryId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Body(zodBody(createCategorySchema)) dto: CreateCategoryDto,
  ) {
    return this.categories.create(user.id, householdId, dto);
  }

  @Patch(':categoryId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body(zodBody(updateCategorySchema)) dto: UpdateCategoryDto,
  ) {
    return this.categories.update(user.id, householdId, categoryId, dto);
  }

  @Delete(':categoryId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
  ) {
    return this.categories.remove(user.id, householdId, categoryId);
  }
}
