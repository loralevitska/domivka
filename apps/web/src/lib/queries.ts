'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { api, newIdempotencyKey } from './api-client';
import type {
  CategorySummary,
  DashboardStats,
  HouseholdDetail,
  HouseholdSummary,
  ItemDetail,
  ItemsPage,
  LocationContents,
  LocationNode,
  SearchResult,
  ShoppingList,
} from './types';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  КЛЮЧІ КЕШУ
 *
 *  Ієрархічні масиви, а не рядки. Це не стиль, це механіка:
 *  invalidateQueries({ queryKey: ['items', householdId] }) скине ВСІ запити,
 *  чий ключ починається з цього префікса — і список, і фільтри, і сторінки.
 *  З рядковими ключами довелося б перелічувати їх руками й неминуче забути один.
 *
 *  Правило: ключ має містити все, від чого залежить відповідь. Забула
 *  householdId у ключі — і при перемиканні домівки побачиш чужі дані з кешу.
 *  Це один із найнеприємніших багів, бо виглядає як витік даних.
 * ═════════════════════════════════════════════════════════════════════════════
 */
export const queryKeys = {
  me: ['me'] as const,
  households: ['households'] as const,
  household: (id: string) => ['households', id] as const,
  stats: (householdId: string) => ['stats', householdId] as const,
  items: (householdId: string, filters?: Record<string, unknown>) =>
    ['items', householdId, filters ?? {}] as const,
  item: (householdId: string, itemId: string) => ['items', householdId, 'detail', itemId] as const,
  locations: (householdId: string) => ['locations', householdId] as const,
  location: (householdId: string, locationId: string) =>
    ['locations', householdId, locationId] as const,
  categories: (householdId: string) => ['categories', householdId] as const,
  category: (householdId: string, categoryId: string) =>
    ['categories', householdId, categoryId] as const,
  shoppingList: (householdId: string) => ['shopping-list', householdId] as const,
  search: (householdId: string, query: string) => ['search', householdId, query] as const,
};

// ── ЧИТАННЯ ─────────────────────────────────────────────────────────────────

export function useStats(householdId: string | null) {
  return useQuery({
    queryKey: queryKeys.stats(householdId ?? ''),
    queryFn: ({ signal }) => api.get<DashboardStats>(`/households/${householdId}/items/stats`, signal),
    // enabled — захист від запиту з householdId === null.
    // Без нього React Query сходить на /households/null/... і отримає 400.
    enabled: Boolean(householdId),
  });
}

export function useHouseholds() {
  return useQuery({
    queryKey: queryKeys.households,
    queryFn: ({ signal }) => api.get<HouseholdSummary[]>('/households', signal),
  });
}

export function useHouseholdDetail(householdId: string | null) {
  return useQuery({
    queryKey: queryKeys.household(householdId ?? ''),
    queryFn: ({ signal }) => api.get<HouseholdDetail>(`/households/${householdId}`, signal),
    enabled: Boolean(householdId),
  });
}

/**
 * СПИСОК РЕЧЕЙ — нескінченний скрол на keyset-пагінації.
 *
 * useInfiniteQuery і курсорна пагінація створені одне для одного:
 * getNextPageParam просто бере nextCursor із попередньої сторінки.
 * З OFFSET-пагінацією тут була б додаткова проблема — «зсув сторінок»:
 * поки ти гортаєш, хтось додав річ, і один елемент показується двічі
 * (або зникає). Keyset від цього не страждає: курсор привʼязаний до рядка,
 * а не до порядкового номера.
 */
export function useItems(
  householdId: string | null,
  filters: { categoryId?: string; locationId?: string; lowOnly?: boolean } = {},
) {
  return useInfiniteQuery({
    queryKey: queryKeys.items(householdId ?? '', filters),
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (filters.categoryId) params.set('categoryId', filters.categoryId);
      if (filters.locationId) params.set('locationId', filters.locationId);
      if (filters.lowOnly) params.set('lowOnly', 'true');
      if (pageParam) params.set('cursor', pageParam);

      return api.get<ItemsPage>(`/households/${householdId}/items?${params.toString()}`, signal);
    },
    initialPageParam: '',
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(householdId),
  });
}

export function useItem(householdId: string | null, itemId: string) {
  return useQuery({
    queryKey: queryKeys.item(householdId ?? '', itemId),
    queryFn: ({ signal }) => api.get<ItemDetail>(`/households/${householdId}/items/${itemId}`, signal),
    enabled: Boolean(householdId && itemId),
  });
}

export function useLocationTree(householdId: string | null) {
  return useQuery({
    queryKey: queryKeys.locations(householdId ?? ''),
    queryFn: ({ signal }) => api.get<LocationNode[]>(`/households/${householdId}/locations`, signal),
    enabled: Boolean(householdId),
  });
}

export function useLocationContents(householdId: string | null, locationId: string) {
  return useQuery({
    queryKey: queryKeys.location(householdId ?? '', locationId),
    queryFn: ({ signal }) =>
      api.get<LocationContents>(`/households/${householdId}/locations/${locationId}`, signal),
    enabled: Boolean(householdId && locationId),
  });
}

export function useCategories(householdId: string | null) {
  return useQuery({
    queryKey: queryKeys.categories(householdId ?? ''),
    queryFn: ({ signal }) => api.get<CategorySummary[]>(`/households/${householdId}/categories`, signal),
    enabled: Boolean(householdId),
  });
}

export function useCategoryContents(householdId: string | null, categoryId: string) {
  return useQuery({
    queryKey: queryKeys.category(householdId ?? '', categoryId),
    queryFn: ({ signal }) =>
      api.get<{ category: CategorySummary; items: ItemDetail[] }>(
        `/households/${householdId}/categories/${categoryId}`,
        signal,
      ),
    enabled: Boolean(householdId && categoryId),
  });
}

export function useShoppingList(householdId: string | null) {
  return useQuery({
    queryKey: queryKeys.shoppingList(householdId ?? ''),
    queryFn: ({ signal }) => api.get<ShoppingList>(`/households/${householdId}/shopping-list`, signal),
    enabled: Boolean(householdId),
  });
}

/**
 * ПОШУК.
 *
 * Тут показані ТРИ речі, які React Query дає з коробки і які інакше
 * довелося б писати руками:
 *
 *  1. ДЕДУПЛІКАЦІЯ. Два компоненти запитали той самий queryKey одночасно —
 *     мережевий запит буде ОДИН.
 *  2. КЕШУВАННЯ за ключем. Користувач стер літеру й повернув її назад —
 *     результат візьметься з кешу миттєво, без запиту.
 *  3. СКАСУВАННЯ. signal прокидається у fetch, і застарілий запит реально
 *     обривається. Саме це рятує від race condition, коли повільна відповідь
 *     на «ск» приходить ПІСЛЯ швидкої відповіді на «скотч» і затирає її.
 *     Детальний розбір — у components/search-box.tsx.
 */
export function useSearch(householdId: string | null, query: string) {
  return useQuery({
    queryKey: queryKeys.search(householdId ?? '', query),
    queryFn: ({ signal }) =>
      api.get<{ query: string; results: SearchResult[] }>(
        `/households/${householdId}/search?q=${encodeURIComponent(query)}`,
        signal,
      ),
    enabled: Boolean(householdId) && query.trim().length >= 2,

    // Поки вантажиться новий запит — показуємо попередні результати замість
    // порожнього екрана. Список не «блимає» на кожній натиснутій літері.
    placeholderData: (previous) => previous,

    // Результати пошуку не протухають миттєво: 30 секунд достатньо,
    // щоб гортання туди-сюди не смикало мережу.
    staleTime: 30_000,
  });
}

// ── ЗМІНИ ───────────────────────────────────────────────────────────────────

/**
 * ⭐ ЗМІНА КІЛЬКОСТІ З ОПТИМІСТИЧНИМ ОНОВЛЕННЯМ
 *
 * Це та частина фронтенду, яку питають найчастіше після useEffect.
 *
 * ЯК ЦЕ ПРАЦЮЄ (чотири кроки, кожен обовʼязковий):
 *   onMutate   — скасувати активні запити (інакше відповідь у польоті
 *                затре наш оптимістичний стан), зберегти знімок кешу
 *                й одразу намалювати очікуваний результат;
 *   onError    — відкотити кеш зі знімка. Без цього при помилці на екрані
 *                лишиться значення, якого на сервері немає, — і людина
 *                піде в магазин за тим, що вдома є;
 *   onSettled  — інвалідувати й перечитати правду з сервера;
 *   повернене з onMutate значення приходить у onError як context.
 *
 * ⚠️ cancelQueries — крок, який пропускають найчастіше, і саме він
 * перетворює оптимістичне оновлення на джерело мерехтіння.
 */
export function useAdjustQuantity(householdId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ itemId, delta }: { itemId: string; delta: number }) =>
      api.post<{ id: string; quantity: number }>(
        `/households/${householdId}/items/${itemId}/quantity`,
        { delta },
      ),

    onMutate: async ({ itemId, delta }) => {
      const detailKey = queryKeys.item(householdId, itemId);
      await queryClient.cancelQueries({ queryKey: detailKey });

      const previous = queryClient.getQueryData<ItemDetail>(detailKey);
      if (previous) {
        queryClient.setQueryData<ItemDetail>(detailKey, {
          ...previous,
          quantity: Math.max(0, previous.quantity + delta),
        });
      }

      return { previous, detailKey };
    },

    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.detailKey, context.previous);
      }
    },

    onSettled: (_data, _error, variables) => {
      // Скидаємо і картку, і всі списки: кількість видно в обох місцях.
      void queryClient.invalidateQueries({ queryKey: queryKeys.item(householdId, variables.itemId) });
      void queryClient.invalidateQueries({ queryKey: ['items', householdId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats(householdId) });
    },
  });
}

export function useAddToShoppingList(householdId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { itemId?: string; customName?: string; quantity?: number; unit?: string }) =>
      api.post<{ id: string; name: string }>(
        `/households/${householdId}/shopping-list/items`,
        input,
        // Ключ генерується ОДИН РАЗ на виклик мутації. React Query при
        // ретраї викличе mutationFn заново — і згенерує новий ключ.
        // Для повної коректності ключ треба зберігати у змінних мутації;
        // це навмисно лишено як вправа в docs/EXERCISES.md.
        { idempotencyKey: newIdempotencyKey() },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.shoppingList(householdId) });
    },
  });
}

export function useToggleShoppingItem(householdId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ entryId, isDone }: { entryId: string; isDone: boolean }) =>
      api.patch(`/households/${householdId}/shopping-list/items/${entryId}`, { isDone }),

    // Оптимістично — бо в магазині зі слабким інтернетом чекати відповіді
    // на кожен чекбокс нестерпно.
    onMutate: async ({ entryId, isDone }) => {
      const key = queryKeys.shoppingList(householdId);
      await queryClient.cancelQueries({ queryKey: key });

      const previous = queryClient.getQueryData<ShoppingList>(key);
      if (previous) {
        queryClient.setQueryData<ShoppingList>(key, {
          ...previous,
          items: previous.items.map((entry) => (entry.id === entryId ? { ...entry, isDone } : entry)),
        });
      }

      return { previous, key };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.shoppingList(householdId) });
    },
  });
}

export function useRemoveShoppingItem(householdId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (entryId: string) =>
      api.delete(`/households/${householdId}/shopping-list/items/${entryId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.shoppingList(householdId) });
    },
  });
}

export function useMarkPurchased(householdId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ entryId, ...body }: { entryId: string; quantity?: number; shopName?: string; price?: number }) =>
      api.post(`/households/${householdId}/shopping-list/items/${entryId}/purchased`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.shoppingList(householdId) });
      void queryClient.invalidateQueries({ queryKey: ['items', householdId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats(householdId) });
    },
  });
}

export function useDeleteItem(householdId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (itemId: string) => api.delete(`/households/${householdId}/items/${itemId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['items', householdId] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats(householdId) });
    },
  });
}

// ── МІСЦЯ ЗБЕРІГАННЯ ────────────────────────────────────────────────────────

/**
 * Три мутації для локацій написані однаково, і це навмисно.
 *
 * ⚠️ Ключовий момент — інвалідація за ПРЕФІКСОМ: `['locations', householdId]`.
 * Вона скине і дерево, і сторінку кожної окремої локації. Перелічувати
 * конкретні ключі руками означає рано чи пізно забути один — і побачити
 * перейменовану кімнату в дереві, але стару назву в хлібних крихтах.
 *
 * Плюс скидаємо `items`: у картці речі показується назва місця, і після
 * перейменування вона теж має оновитись.
 */
function useInvalidateLocations(householdId: string) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['locations', householdId] });
    void queryClient.invalidateQueries({ queryKey: ['items', householdId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.stats(householdId) });
  };
}

export function useCreateLocation(householdId: string) {
  const invalidate = useInvalidateLocations(householdId);

  return useMutation({
    mutationFn: (input: {
      name: string;
      kind: 'room' | 'furniture' | 'container';
      parentId?: string | null;
      icon?: string | null;
    }) => api.post<{ id: string }>(`/households/${householdId}/locations`, input),
    onSuccess: invalidate,
  });
}

export function useUpdateLocation(householdId: string) {
  const invalidate = useInvalidateLocations(householdId);

  return useMutation({
    mutationFn: ({
      locationId,
      ...input
    }: {
      locationId: string;
      name?: string;
      kind?: 'room' | 'furniture' | 'container';
      parentId?: string | null;
      icon?: string | null;
    }) => api.patch(`/households/${householdId}/locations/${locationId}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteLocation(householdId: string) {
  const invalidate = useInvalidateLocations(householdId);

  return useMutation({
    mutationFn: (locationId: string) =>
      api.delete(`/households/${householdId}/locations/${locationId}`),
    onSuccess: invalidate,
  });
}

// ── КАТЕГОРІЇ ───────────────────────────────────────────────────────────────

function useInvalidateCategories(householdId: string) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['categories', householdId] });
    void queryClient.invalidateQueries({ queryKey: ['items', householdId] });
  };
}

export function useCreateCategory(householdId: string) {
  const invalidate = useInvalidateCategories(householdId);

  return useMutation({
    mutationFn: (input: { name: string; icon?: string | null }) =>
      api.post<{ id: string }>(`/households/${householdId}/categories`, input),
    onSuccess: invalidate,
  });
}

export function useUpdateCategory(householdId: string) {
  const invalidate = useInvalidateCategories(householdId);

  return useMutation({
    mutationFn: ({
      categoryId,
      ...input
    }: {
      categoryId: string;
      name?: string;
      icon?: string | null;
    }) => api.patch(`/households/${householdId}/categories/${categoryId}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCategory(householdId: string) {
  const invalidate = useInvalidateCategories(householdId);

  return useMutation({
    mutationFn: (categoryId: string) =>
      api.delete(`/households/${householdId}/categories/${categoryId}`),
    onSuccess: invalidate,
  });
}

// ── МІСЦЯ ПОКУПКИ ───────────────────────────────────────────────────────────

export interface PurchaseInput {
  shopName?: string;
  url?: string;
  price?: number;
  currency?: string;
  amount?: number;
  unit?: string;
  note?: string;
}

export function useAddPurchase(householdId: string, itemId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: PurchaseInput) =>
      api.post(`/households/${householdId}/items/${itemId}/purchases`, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.item(householdId, itemId) });
    },
  });
}

export function useRemovePurchase(householdId: string, itemId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (purchaseId: string) =>
      api.delete(`/households/${householdId}/items/${itemId}/purchases/${purchaseId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.item(householdId, itemId) });
    },
  });
}
