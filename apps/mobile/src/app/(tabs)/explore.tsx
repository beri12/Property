import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SlidersHorizontal, Search, SearchX, X } from 'lucide-react-native';
import type { PropertySearchInput, PropertyType } from '@estatex/shared';
import { Chip, ChipRow, EmptyState, ErrorState, IconButton, Skeleton } from '@/components/ui';
import { PropertyGridCard } from '@/components/property';
import { usePropertySearch } from '@/hooks/useProperties';
import { CATEGORY_CHIPS, colors, radius, shadows, spacing, TAB_BAR_CLEARANCE, typography } from '@/lib/theme';

/** Filters arrive from the /filters modal as route params (strings). */
type FilterParams = {
  focus?: string;
  transactionType?: PropertySearchInput['transactionType'];
  minBedrooms?: string;
  minPrice?: string;
  maxPrice?: string;
  currency?: PropertySearchInput['currency'];
  countryCode?: PropertySearchInput['countryCode'];
  sort?: PropertySearchInput['sort'];
};

function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Explore() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<FilterParams>();
  const inputRef = useRef<TextInputInstance>(null);
  const [text, setText] = useState('');
  const [type, setType] = useState<PropertyType | undefined>();
  const q = useDebounced(text.trim());

  useEffect(() => {
    if (params.focus) setTimeout(() => inputRef.current?.focus(), 300);
  }, [params.focus]);

  const query = useMemo<PropertySearchInput>(
    () => ({
      q: q || undefined,
      propertyType: type ? [type] : undefined,
      transactionType: params.transactionType || undefined,
      minBedrooms: params.minBedrooms ? Number(params.minBedrooms) : undefined,
      minPrice: params.minPrice || undefined,
      maxPrice: params.maxPrice || undefined,
      currency: params.currency || undefined,
      countryCode: params.countryCode || undefined,
      sort: params.sort ?? (q ? 'relevance' : 'newest'),
      limit: 20,
    }),
    [
      q,
      type,
      params.transactionType,
      params.minBedrooms,
      params.minPrice,
      params.maxPrice,
      params.currency,
      params.countryCode,
      params.sort,
    ],
  );
  const activeFilters = [params.transactionType, params.minBedrooms, params.minPrice, params.maxPrice, params.countryCode].filter(
    Boolean,
  ).length;

  const search = usePropertySearch(query);
  const items = search.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + spacing[3] }}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Properties
        </Text>
        <View>
          <IconButton
            icon={SlidersHorizontal}
            label={`Filters${activeFilters ? `, ${activeFilters} active` : ''}`}
            onPress={() => router.push({ pathname: '/filters', params: { ...params, focus: undefined } })}
          />
          {activeFilters ? (
            <View style={styles.dot}>
              <Text style={styles.dotText}>{activeFilters}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={[styles.search, shadows.sm]}>
        <Search size={20} color={colors.textSecondary} />
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          placeholder="City, neighbourhood or keyword"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          accessibilityLabel="Search properties"
          style={styles.searchInput}
        />
        {text ? <X size={18} color={colors.textSecondary} onPress={() => setText('')} accessibilityLabel="Clear search" /> : null}
      </View>

      <View style={{ marginTop: spacing[4], marginBottom: spacing[3] }}>
        <ChipRow>
          {CATEGORY_CHIPS.map((c) => (
            <Chip key={c.label} label={c.label} selected={type === c.type} onPress={() => setType(c.type)} />
          ))}
        </ChipRow>
      </View>

      {search.isPending ? (
        <View style={styles.skeletonGrid}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} style={{ width: '48%', height: 220, borderRadius: radius.xl }} />
          ))}
        </View>
      ) : search.isError ? (
        <ErrorState message={search.error.message} onRetry={() => search.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={{ gap: spacing[3] }}
          contentContainerStyle={{ paddingHorizontal: spacing[5], gap: spacing[3], paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}
          renderItem={({ item }) => <PropertyGridCard p={item} style={{ flex: 1, maxWidth: '48.5%' }} />}
          onEndReachedThreshold={0.5}
          onEndReached={() => search.hasNextPage && !search.isFetchingNextPage && search.fetchNextPage()}
          refreshing={search.isRefetching && !search.isFetchingNextPage}
          onRefresh={() => search.refetch()}
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            <EmptyState icon={SearchX} title="No matching properties" message="Try a broader search or remove some filters." />
          }
          ListFooterComponent={
            search.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ margin: spacing[4] }} /> : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5] },
  title: { fontSize: typography.size.xl, fontWeight: '600', color: colors.text },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginTop: spacing[4],
    marginHorizontal: spacing[5],
    height: 52,
    paddingHorizontal: spacing[4],
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: typography.size.base, color: colors.text, height: '100%' },
  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3], paddingHorizontal: spacing[5], justifyContent: 'space-between' },
});
