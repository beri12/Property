import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { CursorPage, PropertyDetailDto, PropertySearchInput, PropertySummaryDto } from '@estatex/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export const propertyKeys = {
  all: ['properties'] as const,
  search: (q: PropertySearchInput) => ['properties', 'search', q] as const,
  featured: (country?: string) => ['properties', 'featured', country ?? 'all'] as const,
  detail: (id: string) => ['properties', 'detail', id] as const,
  similar: (id: string) => ['properties', 'similar', id] as const,
  favorites: ['favorites'] as const,
};

export function useFeaturedProperties(countryCode?: string) {
  return useQuery({
    queryKey: propertyKeys.featured(countryCode),
    queryFn: () => api.properties.featured({ countryCode, limit: 10 }),
  });
}

export function usePropertySearch(query: PropertySearchInput) {
  return useInfiniteQuery({
    queryKey: propertyKeys.search(query),
    queryFn: ({ pageParam }) => api.properties.search({ ...query, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useProperty(id: string) {
  return useQuery({ queryKey: propertyKeys.detail(id), queryFn: () => api.properties.get(id) });
}

export function useSimilarProperties(id: string) {
  return useQuery({ queryKey: propertyKeys.similar(id), queryFn: () => api.properties.similar(id) });
}

export function useFavorites(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: propertyKeys.favorites,
    queryFn: ({ pageParam }) => api.me.favorites({ cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

type SearchCache = InfiniteData<CursorPage<PropertySummaryDto>>;

/**
 * Optimistically toggles a favourite everywhere it is displayed, rolling back
 * on failure. Signed-out users are sent to sign in.
 */
export function useToggleFavorite() {
  const qc = useQueryClient();
  const { user } = useAuth();

  const mutation = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: boolean }): Promise<void> => {
      if (next) await api.properties.favorite(id);
      else await api.properties.unfavorite(id);
    },
    onMutate: async ({ id, next }) => {
      await qc.cancelQueries({ queryKey: propertyKeys.all });
      const snapshot = qc.getQueriesData({ queryKey: propertyKeys.all });
      const patch = <T extends { id: string; isFavorite?: boolean }>(p: T): T => (p.id === id ? { ...p, isFavorite: next } : p);
      qc.setQueriesData<unknown>({ queryKey: propertyKeys.all }, (old: unknown) => {
        if (!old) return old;
        if (Array.isArray(old)) return (old as PropertySummaryDto[]).map(patch);
        if (typeof old === 'object' && 'pages' in (old as object)) {
          const d = old as SearchCache;
          return { ...d, pages: d.pages.map((pg) => ({ ...pg, items: pg.items.map(patch) })) };
        }
        if (typeof old === 'object' && 'id' in (old as object)) return patch(old as PropertyDetailDto);
        return old;
      });
      return { snapshot } as { snapshot: [readonly unknown[], unknown][] };
    },
    onError: (_e, _v, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: propertyKeys.favorites }),
  });

  return (id: string, current: boolean | undefined) => {
    if (!user) {
      router.push('/sign-in');
      return;
    }
    mutation.mutate({ id, next: !current });
  };
}
