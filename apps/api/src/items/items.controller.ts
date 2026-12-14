import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import { ItemsService } from './items.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import {
  adjustQuantitySchema,
  createItemSchema,
  listItemsQuerySchema,
  purchaseInputSchema,
  updateItemSchema,
  type AdjustQuantityDto,
  type CreateItemDto,
  type ListItemsQuery,
  type PurchaseInput,
  type UpdateItemDto,
} from './items.dto';
import type { AuthUser } from '../common/types';

@Controller('households/:householdId/items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Query(zodBody(listItemsQuerySchema)) query: ListItemsQuery,
  ) {
    return this.items.list(user.id, householdId, query);
  }

  @Get('stats')
  stats(@CurrentUser() user: AuthUser, @Param('householdId', ParseUUIDPipe) householdId: string) {
    return this.items.stats(user.id, householdId);
  }

  @Get(':itemId')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.items.findOne(user.id, householdId, itemId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Body(zodBody(createItemSchema)) dto: CreateItemDto,
  ) {
    return this.items.create(user.id, householdId, dto);
  }

  @Patch(':itemId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body(zodBody(updateItemSchema)) dto: UpdateItemDto,
  ) {
    return this.items.update(user.id, householdId, itemId, dto);
  }

  @Post(':itemId/quantity')
  adjustQuantity(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body(zodBody(adjustQuantitySchema)) dto: AdjustQuantityDto,
  ) {
    return this.items.adjustQuantity(user.id, householdId, itemId, dto);
  }

  @Delete(':itemId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.items.remove(user.id, householdId, itemId);
  }

  @Post(':itemId/purchases')
  addPurchase(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body(zodBody(purchaseInputSchema)) dto: PurchaseInput,
  ) {
    return this.items.addPurchase(user.id, householdId, itemId, dto);
  }

  @Delete(':itemId/purchases/:purchaseId')
  removePurchase(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('purchaseId', ParseUUIDPipe) purchaseId: string,
  ) {
    return this.items.removePurchase(user.id, householdId, itemId, purchaseId);
  }
}
