import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Search, UserRound } from 'lucide-react-native';
import type { PropertyType } from '@estatex/shared';
import { Chip, ChipRow, EmptyState, ErrorState, IconButton, SectionHeader, Skeleton } from '@/components/ui';
import { FeaturedCard, PropertyRow } from '@/components/property';
import { useFeaturedProperties, usePropertySearch } from '@/hooks/useProperties';
import { useAuth } from '@/lib/auth';
import { CATEGORY_CHIPS, colors, radius, shadows, spacing, TAB_BAR_CLEARANCE, typography } from '@/lib/theme';

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const [type, setType] = useState<PropertyType | undefined>();

  const featured = useFeaturedProperties();
  const latest = usePropertySearch({ propertyType: type ? [type] : undefined, limit: 10, sort: 'newest' });
  const latestItems = latest.data?.pages.flatMap((p) => p.items) ?? [];
  const cardWidth = Math.min(width - spacing[5] * 2, 520);

  const featuredItems = (featured.data ?? []).filter((p) => !type || p.propertyType === type);
  const refreshing = featured.isRefetching || latest.isRefetching;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + spacing[4], paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.primary}
          onRefresh={() => {
            void featured.refetch();
            void latest.refetch();
          }}
        />
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.h1} accessibilityRole="header">
          Dreams Find{'\n'}
          <Text style={{ fontWeight: '700' }}>Home</Text>
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          <IconButton
            icon={UserRound}
            label={user ? 'Your profile' : 'Sign in'}
            onPress={() => router.push(user ? '/(tabs)/profile' : '/sign-in')}
          />
          <IconButton icon={Bell} label="Notifications" onPress={() => router.push('/(tabs)/messages')} />
        </View>
      </View>

      {/* Search */}
      <Pressable
        accessibilityRole="search"
        accessibilityLabel="Search properties"
        onPress={() => router.push('/(tabs)/explore?focus=1')}
        style={[styles.search, shadows.sm]}
      >
        <Search size={20} color={colors.textSecondary} />
        <Text style={styles.searchText}>Search for the home where love begins…</Text>
      </Pressable>

      {/* Categories */}
      <ChipRow style={{ marginTop: spacing[5] }}>
        {CATEGORY_CHIPS.map((c) => (
          <Chip key={c.label} label={c.label} selected={type === c.type} onPress={() => setType(c.type)} />
        ))}
      </ChipRow>

      {/* Featured carousel */}
      <View style={{ marginTop: spacing[5] }}>
        {featured.isPending ? (
          <Skeleton style={{ height: 320, marginHorizontal: spacing[5], borderRadius: radius['2xl'] }} />
        ) : featured.isError ? (
          <ErrorState onRetry={() => featured.refetch()} />
        ) : featuredItems.length ? (
          <FlatList
            horizontal
            data={featuredItems}
            keyExtractor={(p) => p.id}
            renderItem={({ item }) => <FeaturedCard p={item} width={cardWidth} />}
            showsHorizontalScrollIndicator={false}
            snapToInterval={cardWidth + spacing[3]}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: spacing[5], gap: spacing[3] }}
          />
        ) : null}
      </View>

      {/* Latest list */}
      <View style={{ marginTop: spacing[6] }}>
        <SectionHeader title="Featured Properties" actionLabel="See More" onAction={() => router.push('/(tabs)/explore')} />
        {latest.isPending ? (
          <View style={{ gap: spacing[3], paddingHorizontal: spacing[5] }}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} style={{ height: 142, borderRadius: radius.xl }} />
            ))}
          </View>
        ) : latest.isError ? (
          <ErrorState onRetry={() => latest.refetch()} />
        ) : latestItems.length === 0 ? (
          <EmptyState icon={Search} title="No properties yet" message="Try another category or check back soon." />
        ) : (
          <View style={{ gap: spacing[3] }}>
            {latestItems.map((p) => (
              <PropertyRow key={p.id} p={p} />
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: spacing[5] },
  h1: { fontSize: typography.size['3xl'], lineHeight: 40, color: colors.text, fontWeight: '400', letterSpacing: -0.5 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginTop: spacing[5],
    marginHorizontal: spacing[5],
    height: 56,
    paddingHorizontal: spacing[4],
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  searchText: { color: colors.textMuted, fontSize: typography.size.base },
});
