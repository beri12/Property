import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Heart } from 'lucide-react-native';
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { PropertyRow } from '@/components/property';
import { SignInPrompt } from '@/components/SignInPrompt';
import { useFavorites } from '@/hooks/useProperties';
import { useAuth } from '@/lib/auth';
import { colors, radius, spacing, TAB_BAR_CLEARANCE, typography } from '@/lib/theme';

export default function Saved() {
  const insets = useSafeAreaInsets();
  const { user, isLoading } = useAuth();
  const favorites = useFavorites(!!user);
  const items = favorites.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + spacing[3] }}>
      <Text
        accessibilityRole="header"
        style={{
          fontSize: typography.size.xl,
          fontWeight: '600',
          color: colors.text,
          paddingHorizontal: spacing[5],
          marginBottom: spacing[4],
        }}
      >
        Saved
      </Text>
      {isLoading ? null : !user ? (
        <SignInPrompt icon={Heart} title="Save homes you love" message="Sign in to keep a shortlist across your devices." />
      ) : favorites.isPending ? (
        <View style={{ gap: spacing[3], paddingHorizontal: spacing[5] }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={{ height: 142, borderRadius: radius.xl }} />
          ))}
        </View>
      ) : favorites.isError ? (
        <ErrorState onRetry={() => favorites.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <PropertyRow p={item} />}
          contentContainerStyle={{ gap: spacing[3], paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}
          onEndReached={() => favorites.hasNextPage && !favorites.isFetchingNextPage && favorites.fetchNextPage()}
          refreshing={favorites.isRefetching}
          onRefresh={() => favorites.refetch()}
          ListFooterComponent={favorites.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : undefined}
          ListEmptyComponent={
            <EmptyState
              icon={Heart}
              title="No saved properties yet"
              message="Tap the heart on any listing to save it here."
              action={<Button label="Explore properties" onPress={() => router.push('/(tabs)/explore')} />}
            />
          }
        />
      )}
    </View>
  );
}
