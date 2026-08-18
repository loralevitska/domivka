import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';

import { ShoppingListService } from './shopping-list.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import {
  addShoppingItemSchema,
  purchaseShoppingItemSchema,
  updateShoppingItemSchema,
  type AddShoppingItemDto,
  type PurchaseShoppingItemDto,
  type UpdateShoppingItemDto,
} from './shopping-list.dto';
import type { AuthUser } from '../common/types';

@Controller('households/:householdId/shopping-list')
export class ShoppingListController {
  constructor(private readonly shoppingList: ShoppingListService) {}

  @Get()
  active(@CurrentUser() user: AuthUser, @Param('householdId', ParseUUIDPipe) householdId: string) {
    return this.shoppingList.active(user.id, householdId);
  }

  @Post('items')
  addItem(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Body(zodBody(addShoppingItemSchema)) dto: AddShoppingItemDto,
    /**
     * Заголовок Idempotency-Key. Клієнт генерує UUID один раз на дію
     * (не на спробу!) і повторює його при ретраях.
     * Саме так це працює в Stripe: ключ належить наміру, а не запиту.
     * Фронт: apps/web/src/lib/api-client.ts
     */
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.shoppingList.addItem(user.id, householdId, dto, idempotencyKey);
  }

  @Patch('items/:entryId')
  updateItem(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body(zodBody(updateShoppingItemSchema)) dto: UpdateShoppingItemDto,
  ) {
    return this.shoppingList.updateItem(user.id, householdId, entryId, dto);
  }

  @Post('items/:entryId/purchased')
  markPurchased(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @Body(zodBody(purchaseShoppingItemSchema)) dto: PurchaseShoppingItemDto,
  ) {
    return this.shoppingList.markPurchased(user.id, householdId, entryId, dto);
  }

  @Delete('items/:entryId')
  removeItem(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
  ) {
    return this.shoppingList.removeItem(user.id, householdId, entryId);
  }

  @Post('clear-done')
  clearDone(@CurrentUser() user: AuthUser, @Param('householdId', ParseUUIDPipe) householdId: string) {
    return this.shoppingList.clearDone(user.id, householdId);
  }
}
