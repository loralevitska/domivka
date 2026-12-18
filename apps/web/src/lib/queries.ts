'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { api, newIdempotencyKey } from './api-client';
import type {
  CategoryContents,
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

export function useStats(householdId: string | null) {
  return useQuery({
    queryKey: queryKeys.stats(householdId ?? ''),
    queryFn: ({ signal }) => api.get<DashboardStats>(`/households/${householdId}/items/stats`, signal),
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
      api.get<CategoryContents>(`/households/${householdId}/categories/${categoryId}`, signal),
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

export function useSearch(householdId: string | null, query: string) {
  return useQuery({
    queryKey: queryKeys.search(householdId ?? '', query),
    queryFn: ({ signal }) =>
      api.get<{ query: string; results: SearchResult[] }>(
        `/households/${householdId}/search?q=${encodeURIComponent(query)}`,
        signal,
      ),
    enabled: Boolean(householdId) && query.trim().length >= 2,

    placeholderData: (previous) => previous,

    staleTime: 30_000,
  });
}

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
      // Cancel in-flight fetches so they don't overwrite the optimistic update.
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
        // A retry calls mutationFn again and gets a new key.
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
  const queryClient = useQueryClient();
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
      photoPath?: string | null;
    }) =>
      api.patch<LocationContents['location']>(
        `/households/${householdId}/locations/${locationId}`,
        input,
      ),
    onSuccess: (location) => {
      queryClient.setQueryData<LocationContents>(
        queryKeys.location(householdId, location.id),
        (previous) => previous && { ...previous, location },
      );
      invalidate();
    },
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

export function useInvalidateItemViews(householdId: string) {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: ['categories', householdId] });
    void queryClient.invalidateQueries({ queryKey: ['items', householdId] });
    void queryClient.invalidateQueries({ queryKey: ['locations', householdId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.stats(householdId) });
  };
}

export function useCreateCategory(householdId: string) {
  const invalidate = useInvalidateItemViews(householdId);

  return useMutation({
    mutationFn: (input: { name: string; icon?: string | null; parentId?: string }) =>
      api.post<{ id: string }>(`/households/${householdId}/categories`, input),
    onSuccess: invalidate,
  });
}

export function useUpdateCategory(householdId: string) {
  const invalidate = useInvalidateItemViews(householdId);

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
  const invalidate = useInvalidateItemViews(householdId);

  return useMutation({
    mutationFn: (categoryId: string) =>
      api.delete(`/households/${householdId}/categories/${categoryId}`),
    onSuccess: invalidate,
  });
}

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
