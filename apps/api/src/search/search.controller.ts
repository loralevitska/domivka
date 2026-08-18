import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { z } from 'zod';

import { SearchService } from './search.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { zodBody } from '../common/pipes/zod-validation.pipe';
import type { AuthUser } from '../common/types';

const searchQuerySchema = z.object({
  // .max(100) не для краси: без ліміту довжини хтось надішле рядок на 10 МБ,
  // і ILIKE '%…%' по ньому покладе базу. Обмежуй усе, що приходить ззовні.
  q: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
type SearchQuery = z.infer<typeof searchQuerySchema>;

@Controller('households/:householdId/search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  find(
    @CurrentUser() user: AuthUser,
    @Param('householdId', ParseUUIDPipe) householdId: string,
    @Query(zodBody(searchQuerySchema)) query: SearchQuery,
  ) {
    return this.search.search(user.id, householdId, query.q, query.limit);
  }
}
