import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { CalendarClock, MessageCircle } from 'lucide-react-native';
import type { InquiryStatus } from '@estatex/shared';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { SignInPrompt } from '@/components/SignInPrompt';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, radius, shadows, spacing, TAB_BAR_CLEARANCE, typography } from '@/lib/theme';

const STATUS: Record<InquiryStatus, { label: string; color: string }> = {
  NEW: { label: 'Sent', color: colors.info },
  RESPONDED: { label: 'Agent replied', color: colors.success },
  CLOSED: { label: 'Closed', color: colors.textMuted },
};

/**
 * Your enquiries and viewing requests. Two-way in-app chat arrives with the
 * CRM phase; agents currently reply by email/phone.
 */
export default function Messages() {
  const insets = useSafeAreaInsets();
  const { user, isLoading } = useAuth();
  const inquiries = useInfiniteQuery({
    queryKey: ['inquiries', user?.id],
    queryFn: ({ pageParam }) => api.me.inquiries({ cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!user,
  });
  const items = inquiries.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + spacing[3] }}>
      <Text accessibilityRole="header" style={styles.h1}>
        Messages
      </Text>
      {isLoading ? null : !user ? (
        <SignInPrompt icon={MessageCircle} title="Your conversations" message="Sign in to see your enquiries and viewing requests." />
      ) : inquiries.isPending ? (
        <View style={{ gap: spacing[3], paddingHorizontal: spacing[5] }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={{ height: 96, borderRadius: radius.xl }} />
          ))}
        </View>
      ) : inquiries.isError ? (
        <ErrorState onRetry={() => inquiries.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ gap: spacing[3], paddingHorizontal: spacing[5], paddingBottom: TAB_BAR_CLEARANCE + insets.bottom }}
          refreshing={inquiries.isRefetching}
          onRefresh={() => inquiries.refetch()}
          onEndReached={() => inquiries.hasNextPage && !inquiries.isFetchingNextPage && inquiries.fetchNextPage()}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push(`/property/${item.propertyId}`)}
              style={[styles.card, shadows.sm]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing[2] }}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.propertyTitle}
                </Text>
                <Text style={[styles.status, { color: STATUS[item.status].color }]}>{STATUS[item.status].label}</Text>
              </View>
              <Text style={styles.message} numberOfLines={2}>
                {item.message}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <CalendarClock size={14} color={colors.textMuted} />
                <Text style={styles.meta}>
                  {item.preferredViewingAt
                    ? `Viewing requested for ${new Date(item.preferredViewingAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric' })}`
                    : `Sent ${new Date(item.createdAt).toLocaleDateString()}`}
                </Text>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <EmptyState icon={MessageCircle} title="No messages yet" message="Contact an agent from any listing to start a conversation." />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: typography.size.xl, fontWeight: '600', color: colors.text, paddingHorizontal: spacing[5], marginBottom: spacing[4] },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing[4], gap: spacing[2] },
  title: { flex: 1, fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  status: { fontSize: typography.size.xs, fontWeight: '700' },
  message: { color: colors.textSecondary, fontSize: typography.size.sm, lineHeight: 19 },
  meta: { color: colors.textMuted, fontSize: typography.size.xs },
});
