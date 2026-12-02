import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { Bath, BedDouble, Building2, Heart, Ruler, ShieldCheck } from 'lucide-react-native';
import { formatArea, formatMoney, type PropertySummaryDto } from '@estatex/shared';
import { colors, radius, shadows, spacing, typography, TRANSACTION_LABEL } from '@/lib/theme';
import { useToggleFavorite } from '@/hooks/useProperties';

/* --------------------------- Image with fallback --------------------------- */

export function PropertyImage({ uri, style, alt }: { uri?: string | null; style: StyleProp<ViewStyle>; alt?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View
        style={[style, { backgroundColor: colors.primaryMuted, alignItems: 'center', justifyContent: 'center' }]}
        accessibilityLabel={alt ?? 'No photo available'}
      >
        <Building2 size={36} color={colors.primary} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={[style, { backgroundColor: colors.surfaceMuted }] as never}
      contentFit="cover"
      transition={250}
      recyclingKey={uri}
      accessibilityLabel={alt ?? undefined}
      onError={() => setFailed(true)}
    />
  );
}

/* ------------------------------ Bits ------------------------------ */

/**
 * Card-sized tap target that navigates. Used instead of <Link asChild>, which
 * forwards styles straight to the DOM on web (arrays crash, functions are dropped).
 */
function PressableLink({
  href,
  style,
  children,
  accessibilityLabel,
}: {
  href: Href;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel}
      onPress={() => router.push(href)}
      style={({ pressed }) => [style, pressed && { opacity: 0.92 }]}
    >
      {children}
    </Pressable>
  );
}

export function FavoriteButton({ id, isFavorite, size = 34 }: { id: string; isFavorite?: boolean; size?: number }) {
  const toggle = useToggleFavorite();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isFavorite ? 'Remove from saved' : 'Save property'}
      accessibilityState={{ selected: !!isFavorite }}
      hitSlop={10}
      onPress={() => toggle(id, isFavorite)}
      style={[styles.fav, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Heart
        size={size * 0.5}
        color={isFavorite ? colors.favorite : colors.textSecondary}
        fill={isFavorite ? colors.favorite : 'transparent'}
      />
    </Pressable>
  );
}

export function Price({
  amount,
  currency,
  size = 'md',
  compact,
}: {
  amount: string;
  currency: PropertySummaryDto['price']['currency'];
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
}) {
  const fontSize = size === 'lg' ? typography.size.xl : size === 'sm' ? typography.size.sm : typography.size.md;
  return <Text style={{ color: colors.primary, fontWeight: '700', fontSize }}>{formatMoney(amount, currency, { compact })}</Text>;
}

/** Bed · Bath · Area pill — the floating spec bar from the design. */
export function SpecBar({
  p,
  style,
  size = 'md',
}: {
  p: Pick<PropertySummaryDto, 'bedrooms' | 'bathrooms' | 'interiorAreaSqm' | 'landAreaSqm'>;
  style?: StyleProp<ViewStyle>;
  size?: 'sm' | 'md';
}) {
  const area = formatArea(p.interiorAreaSqm ?? p.landAreaSqm);
  const items = [
    p.bedrooms != null
      ? { Icon: BedDouble, text: size === 'sm' ? `${p.bedrooms}` : `${p.bedrooms} Bed`, a11y: `${p.bedrooms} bedrooms` }
      : null,
    p.bathrooms != null
      ? { Icon: Bath, text: size === 'sm' ? `${p.bathrooms}` : `${p.bathrooms} Bath`, a11y: `${p.bathrooms} bathrooms` }
      : null,
    area ? { Icon: Ruler, text: area, a11y: area } : null,
  ].filter(Boolean) as { Icon: typeof BedDouble; text: string; a11y: string }[];
  if (!items.length) return null;
  return (
    <View
      style={[styles.specBar, size === 'sm' && styles.specBarSm, style]}
      accessible
      accessibilityLabel={items.map((i) => i.a11y).join(', ')}
    >
      {items.map(({ Icon, text }, i) => (
        <View key={text} style={[styles.specItem, i > 0 && styles.specDivider]}>
          <Icon size={size === 'sm' ? 14 : 16} color={colors.primary} />
          <Text style={[styles.specText, size === 'sm' && { fontSize: typography.size.xs }]}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

function VerifiedBadge() {
  return (
    <View style={styles.badge} accessibilityLabel="Verified listing">
      <ShieldCheck size={12} color={colors.onPrimary} />
      <Text style={styles.badgeText}>Verified</Text>
    </View>
  );
}

/* ------------------------------ Cards ------------------------------ */

/** Large hero card used in the Home carousel. */
export const FeaturedCard = memo(function FeaturedCard({ p, width }: { p: PropertySummaryDto; width: number }) {
  return (
    <PressableLink
      href={`/property/${p.id}`}
      accessibilityLabel={`${p.title}, ${formatMoney(p.price.amount, p.price.currency)}`}
      style={{ width, paddingBottom: 26 }}
    >
      <View style={[styles.featured, shadows.md]}>
        <PropertyImage uri={p.coverImage?.url} alt={p.coverImage?.alt} style={StyleSheet.absoluteFill} />
        <View style={styles.featuredTop}>
          {p.verificationStatus === 'VERIFIED' ? <VerifiedBadge /> : <View />}
          <FavoriteButton id={p.id} isFavorite={p.isFavorite} />
        </View>
      </View>
      <SpecBar p={p} style={styles.featuredSpec} />
    </PressableLink>
  );
});

/** Horizontal list item: image left, details right. */
export const PropertyRow = memo(function PropertyRow({ p }: { p: PropertySummaryDto }) {
  return (
    <PressableLink href={`/property/${p.id}`} style={[styles.row, shadows.sm]}>
      <PropertyImage uri={p.coverImage?.url} alt={p.coverImage?.alt} style={styles.rowImage} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] }}>
          <Text style={styles.title} numberOfLines={2}>
            {p.title}
          </Text>
          <FavoriteButton id={p.id} isFavorite={p.isFavorite} size={30} />
        </View>
        <Text style={styles.location} numberOfLines={1}>
          {[p.location.neighborhood, p.location.city].filter(Boolean).join(', ')}
        </Text>
        <Price amount={p.price.amount} currency={p.price.currency} />
        <SpecBar p={p} size="sm" style={styles.rowSpec} />
      </View>
    </PressableLink>
  );
});

/** Grid card for Explore (two columns). */
export const PropertyGridCard = memo(function PropertyGridCard({ p, style }: { p: PropertySummaryDto; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <PressableLink href={`/property/${p.id}`} style={[styles.grid, shadows.sm]}>
        <View>
          <PropertyImage uri={p.coverImage?.url} alt={p.coverImage?.alt} style={styles.gridImage} />
          <View style={{ position: 'absolute', top: spacing[2], right: spacing[2] }}>
            <FavoriteButton id={p.id} isFavorite={p.isFavorite} size={30} />
          </View>
          <View style={styles.txTag}>
            <Text style={styles.txTagText}>{TRANSACTION_LABEL[p.transactionType]}</Text>
          </View>
        </View>
        <Text style={[styles.title, { marginTop: spacing[2] }]} numberOfLines={1}>
          {p.title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
          <Text style={[styles.location, { flex: 1 }]} numberOfLines={1}>
            {p.location.city}
          </Text>
          <Price amount={p.price.amount} currency={p.price.currency} size="sm" compact />
        </View>
      </PressableLink>
    </View>
  );
});

const styles = StyleSheet.create({
  fav: { backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  specBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    borderWidth: 1,
    borderColor: colors.primaryMuted,
  },
  specBarSm: {
    paddingVertical: 6,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    borderRadius: 0,
  },
  specItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing[3] },
  specDivider: { borderLeftWidth: 1, borderLeftColor: colors.border, borderStyle: 'dashed' },
  specText: { color: colors.text, fontSize: typography.size.sm, fontWeight: '500' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  badgeText: { color: colors.onPrimary, fontSize: typography.size.xs, fontWeight: '700' },
  featured: {
    height: 300,
    borderRadius: radius['2xl'],
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  featuredTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing[4] },
  featuredSpec: { position: 'absolute', bottom: 0, alignSelf: 'center', ...shadows.sm },
  row: {
    flexDirection: 'row',
    gap: spacing[3],
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing[3],
    marginHorizontal: spacing[5],
  },
  rowImage: { width: 118, height: 118, borderRadius: radius.lg },
  rowSpec: { marginTop: 'auto' },
  grid: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing[2], paddingBottom: spacing[3] },
  gridImage: { width: '100%', aspectRatio: 1.05, borderRadius: radius.lg },
  txTag: {
    position: 'absolute',
    left: spacing[2],
    bottom: spacing[2],
    backgroundColor: 'rgba(18,20,18,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  txTagText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  title: { flex: 1, fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  location: { fontSize: typography.size.sm, color: colors.textSecondary },
});
