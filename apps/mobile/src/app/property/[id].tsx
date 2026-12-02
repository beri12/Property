import { useState } from 'react';
import { FlatList, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Box, CheckCircle2, MapPin, Phone, Share2, ShieldCheck, UserRound } from 'lucide-react-native';
import { ApiError } from '@estatex/api-client';
import { formatMoney } from '@estatex/shared';
import { Button, EmptyState, ErrorState, IconButton, Skeleton } from '@/components/ui';
import { FavoriteButton, PropertyImage, PropertyRow, SpecBar } from '@/components/property';
import { useProperty, useSimilarProperties } from '@/hooks/useProperties';
import { colors, PROPERTY_TYPE_LABEL, radius, shadows, spacing, TRANSACTION_LABEL, typography } from '@/lib/theme';
import * as ExpoLinking from 'expo-linking';

export default function PropertyDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const property = useProperty(id);
  const similar = useSimilarProperties(id);
  const [imageIndex, setImageIndex] = useState(0);

  if (property.isPending) {
    return (
      <View
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + spacing[16], padding: spacing[5], gap: spacing[4] }}
      >
        <Skeleton style={{ height: 340, borderRadius: radius['2xl'] }} />
        <Skeleton style={{ height: 32, width: '70%' }} />
        <Skeleton style={{ height: 60 }} />
      </View>
    );
  }
  if (property.isError) {
    const notFound = property.error instanceof ApiError && property.error.status === 404;
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        {notFound ? (
          <EmptyState
            icon={MapPin}
            title="Listing unavailable"
            message="This property is no longer listed."
            action={<Button label="Back" variant="secondary" onPress={() => router.back()} />}
          />
        ) : (
          <ErrorState onRetry={() => property.refetch()} />
        )}
      </View>
    );
  }

  const p = property.data;
  const images = p.images.length ? p.images : [null];
  const heroWidth = width - spacing[5] * 2;
  const place = [p.location.neighborhood, p.location.city].filter(Boolean).join(', ');

  const openMaps = () => {
    if (p.location.latitude == null || p.location.longitude == null) return;
    const { latitude: lat, longitude: lng } = p.location;
    const url = Platform.select({
      ios: `http://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(place)}`,
      default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    });
    void Linking.openURL(url);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing[3], paddingBottom: 130 + insets.bottom }}>
        {/* Header */}
        <View style={styles.header}>
          <IconButton icon={ArrowLeft} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} />
          <Text style={styles.headerTitle} accessibilityRole="header">
            Property Details
          </Text>
          <IconButton
            icon={Share2}
            label="Share property"
            onPress={() =>
              Share.share({
                message: `${p.title} — ${formatMoney(p.price.amount, p.price.currency)}\n${ExpoLinking.createURL(`/property/${p.id}`)}`,
              })
            }
          />
        </View>

        {/* Gallery */}
        <View style={[styles.gallery, shadows.md, { width: heroWidth }]}>
          <FlatList
            data={images}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            keyExtractor={(img, i) => img?.id ?? String(i)}
            onMomentumScrollEnd={(e) => setImageIndex(Math.round(e.nativeEvent.contentOffset.x / heroWidth))}
            renderItem={({ item }) => (
              <PropertyImage uri={item?.url} alt={item?.alt ?? p.title} style={{ width: heroWidth, height: 340 }} />
            )}
          />
          <View style={styles.galleryTop}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>{TRANSACTION_LABEL[p.transactionType]}</Text>
            </View>
            <FavoriteButton id={p.id} isFavorite={p.isFavorite} size={40} />
          </View>
          {images.length > 1 ? (
            <View style={styles.dots} accessibilityLabel={`Photo ${imageIndex + 1} of ${images.length}`}>
              {images.map((_, i) => (
                <View key={i} style={[styles.dot, i === imageIndex && styles.dotActive]} />
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: spacing[5], marginTop: spacing[5], gap: spacing[2] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
            <Text style={styles.type}>{PROPERTY_TYPE_LABEL[p.propertyType]}</Text>
            {p.verificationStatus === 'VERIFIED' ? (
              <View style={styles.verified}>
                <ShieldCheck size={12} color={colors.primary} />
                <Text style={styles.verifiedText}>Verified</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.title}>{p.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <MapPin size={14} color={colors.textSecondary} />
            <Text style={styles.muted}>{place}</Text>
          </View>
          <Text style={styles.price}>
            {formatMoney(p.price.amount, p.price.currency)}
            {p.transactionType.endsWith('RENT') ? <Text style={styles.muted}> / month</Text> : null}
          </Text>
        </View>

        <SpecBar p={p} style={{ marginHorizontal: spacing[5], marginTop: spacing[4], alignSelf: 'flex-start' }} />

        <Section title="About this property">
          <Text style={styles.body}>{p.description}</Text>
        </Section>

        <Section title="Details">
          <View style={styles.facts}>
            {[
              ['Floors', p.floors],
              ['Parking', p.parkingSpaces],
              ['Year built', p.yearBuilt],
              ['Furnishing', p.furnishing?.replace('_', ' ').toLowerCase()],
              ['Land area', p.landAreaSqm ? `${p.landAreaSqm} m²` : null],
              ['Condition', p.condition],
            ]
              .filter(([, v]) => v != null && v !== '')
              .map(([k, v]) => (
                <View key={String(k)} style={styles.fact}>
                  <Text style={styles.factLabel}>{k}</Text>
                  <Text style={styles.factValue}>{String(v)}</Text>
                </View>
              ))}
          </View>
        </Section>

        {p.amenities.length ? (
          <Section title="Amenities">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
              {p.amenities.map((a) => (
                <View key={a} style={styles.amenity}>
                  <CheckCircle2 size={14} color={colors.primary} />
                  <Text style={styles.amenityText}>{a}</Text>
                </View>
              ))}
            </View>
          </Section>
        ) : null}

        {/* Immersive: only claimed when a real 3D model / tour exists. */}
        {p.has3dModel || p.virtualTourUrl ? (
          <Section title="Virtual tour">
            <Button
              label="Open virtual tour"
              variant="secondary"
              icon={Box}
              onPress={() => p.virtualTourUrl && Linking.openURL(p.virtualTourUrl)}
            />
          </Section>
        ) : null}

        {p.agent ? (
          <Section title="Listing Manager">
            <View style={[styles.agent, shadows.sm]}>
              <View style={styles.avatar}>
                {p.agent.avatarUrl ? (
                  <PropertyImage uri={p.agent.avatarUrl} style={styles.avatar} />
                ) : (
                  <UserRound size={24} color={colors.primary} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.agentName}>
                  {p.agent.firstName} {p.agent.lastName}
                </Text>
                <Text style={styles.muted}>{p.organization.name}</Text>
              </View>
              {p.agent.phone ? (
                <IconButton
                  icon={Phone}
                  variant="primary"
                  label={`Call ${p.agent.firstName}`}
                  onPress={() => Linking.openURL(`tel:${p.agent!.phone}`)}
                />
              ) : null}
            </View>
          </Section>
        ) : null}

        <Section title="Location">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open location in maps"
            onPress={openMaps}
            style={[styles.location, shadows.sm]}
          >
            <MapPin size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.agentName}>{place}</Text>
              <Text style={styles.muted}>
                {p.location.approximate
                  ? 'Approximate area — exact address shared by the agent'
                  : (p.location.addressLine ?? 'Open in maps')}
              </Text>
            </View>
          </Pressable>
        </Section>

        {similar.data?.length ? (
          <Section title="Similar properties" flush>
            <View style={{ gap: spacing[3] }}>
              {similar.data.slice(0, 4).map((s) => (
                <PropertyRow key={s.id} p={s} />
              ))}
            </View>
          </Section>
        ) : null}
      </ScrollView>

      <View style={[styles.cta, { paddingBottom: insets.bottom + spacing[3] }]}>
        <Button
          label="Schedule Now"
          onPress={() => router.push(`/inquire/${p.id}`)}
          accessibilityHint="Request a viewing or contact the agent"
        />
      </View>
    </View>
  );
}

function Section({ title, children, flush }: { title: string; children: React.ReactNode; flush?: boolean }) {
  return (
    <View style={{ marginTop: spacing[6], gap: spacing[3], paddingHorizontal: flush ? 0 : spacing[5] }}>
      <Text style={[styles.section, flush && { paddingHorizontal: spacing[5] }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[5],
    marginBottom: spacing[4],
  },
  headerTitle: { fontSize: typography.size.lg, fontWeight: '600', color: colors.text },
  gallery: {
    alignSelf: 'center',
    borderRadius: radius['2xl'],
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  galleryTop: {
    position: 'absolute',
    top: spacing[4],
    left: spacing[4],
    right: spacing[4],
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tag: { backgroundColor: 'rgba(18,20,18,0.6)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full },
  tagText: { color: '#fff', fontWeight: '600', fontSize: typography.size.sm },
  dots: { position: 'absolute', bottom: spacing[3], alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.6)' },
  dotActive: { backgroundColor: '#fff', width: 18 },
  type: { color: colors.primary, fontWeight: '600', fontSize: typography.size.sm, textTransform: 'uppercase', letterSpacing: 0.6 },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryMuted,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  verifiedText: { color: colors.primary, fontSize: typography.size.xs, fontWeight: '700' },
  title: { fontSize: typography.size['2xl'], fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  price: { fontSize: typography.size.xl, fontWeight: '700', color: colors.primary, marginTop: spacing[1] },
  muted: { color: colors.textSecondary, fontSize: typography.size.sm },
  section: { fontSize: typography.size.lg, fontWeight: '600', color: colors.text },
  body: { fontSize: typography.size.base, lineHeight: 23, color: colors.textSecondary },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  fact: { width: '47%', backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing[3] },
  factLabel: { color: colors.textMuted, fontSize: typography.size.xs, textTransform: 'uppercase', letterSpacing: 0.5 },
  factValue: { color: colors.text, fontSize: typography.size.base, fontWeight: '600', marginTop: 2, textTransform: 'capitalize' },
  amenity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  amenityText: { color: colors.text, fontSize: typography.size.sm },
  agent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.surface,
    padding: spacing[3],
    borderRadius: radius.xl,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agentName: { fontSize: typography.size.md, fontWeight: '600', color: colors.text },
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.surface,
    padding: spacing[4],
    borderRadius: radius.xl,
  },
  cta: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing[5],
    paddingTop: spacing[3],
    backgroundColor: colors.background,
  },
});
