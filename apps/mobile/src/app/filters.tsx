import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import type { CountryCode, CurrencyCode, PropertySort, TransactionType } from '@estatex/shared';
import { Button, Chip, IconButton, TextField } from '@/components/ui';
import { colors, spacing, typography } from '@/lib/theme';

const COUNTRIES: { code: CountryCode; label: string; currency: CurrencyCode }[] = [
  { code: 'ET', label: 'Ethiopia', currency: 'ETB' },
  { code: 'AE', label: 'UAE', currency: 'AED' },
  { code: 'GB', label: 'UK', currency: 'GBP' },
  { code: 'IE', label: 'Ireland', currency: 'EUR' },
];
const TX: { value: TransactionType; label: string }[] = [
  { value: 'SALE', label: 'Buy' },
  { value: 'LONG_TERM_RENT', label: 'Rent' },
  { value: 'SHORT_TERM_RENT', label: 'Short stay' },
  { value: 'OFF_PLAN', label: 'Off-plan' },
];
const SORTS: { value: PropertySort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price ↑' },
  { value: 'price_desc', label: 'Price ↓' },
];

type Params = Partial<Record<'transactionType' | 'minBedrooms' | 'minPrice' | 'maxPrice' | 'currency' | 'countryCode' | 'sort', string>>;

/**
 * Advanced filters. Price ranges are always tied to one currency (chosen via
 * the market), so prices in different currencies are never compared.
 */
export default function Filters() {
  const insets = useSafeAreaInsets();
  const initial = useLocalSearchParams<Params>();
  const [f, setF] = useState<Params>(initial);
  const set = (patch: Params) => setF((prev) => ({ ...prev, ...patch }));
  const toggle = (key: keyof Params, value: string) => set({ [key]: f[key] === value ? undefined : value });
  const market = COUNTRIES.find((c) => c.code === f.countryCode);
  const priceDisabled = !market;

  const apply = () => {
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== ''));
    if (!market) {
      delete params.minPrice;
      delete params.maxPrice;
      delete params.currency;
    }
    router.dismissTo({ pathname: '/(tabs)/explore', params });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.header, { paddingTop: spacing[4] }]}>
        <Text style={styles.title} accessibilityRole="header">
          Filters
        </Text>
        <IconButton icon={X} label="Close filters" variant="muted" size={40} onPress={() => router.back()} />
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing[5], gap: spacing[6], paddingBottom: 140 }}>
        <Section title="Market">
          {COUNTRIES.map((c) => (
            <Chip
              key={c.code}
              label={c.label}
              selected={f.countryCode === c.code}
              onPress={() =>
                set({
                  countryCode: f.countryCode === c.code ? undefined : c.code,
                  currency: f.countryCode === c.code ? undefined : c.currency,
                })
              }
            />
          ))}
        </Section>
        <Section title="Looking to">
          {TX.map((t) => (
            <Chip
              key={t.value}
              label={t.label}
              selected={f.transactionType === t.value}
              onPress={() => toggle('transactionType', t.value)}
            />
          ))}
        </Section>
        <Section title="Bedrooms">
          {['1', '2', '3', '4', '5'].map((n) => (
            <Chip key={n} label={`${n}+`} selected={f.minBedrooms === n} onPress={() => toggle('minBedrooms', n)} />
          ))}
        </Section>
        <View style={{ gap: spacing[3] }}>
          <Text style={styles.section}>Price {market ? `(${market.currency})` : ''}</Text>
          {priceDisabled ? <Text style={styles.hint}>Choose a market to filter by price.</Text> : null}
          <View style={{ flexDirection: 'row', gap: spacing[3] }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Min"
                keyboardType="numeric"
                editable={!priceDisabled}
                value={f.minPrice ?? ''}
                onChangeText={(v) => set({ minPrice: v.replace(/[^\d]/g, '') })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Max"
                keyboardType="numeric"
                editable={!priceDisabled}
                value={f.maxPrice ?? ''}
                onChangeText={(v) => set({ maxPrice: v.replace(/[^\d]/g, '') })}
              />
            </View>
          </View>
        </View>
        <Section title="Sort by">
          {SORTS.map((s) => (
            <Chip key={s.value} label={s.label} selected={(f.sort ?? 'newest') === s.value} onPress={() => set({ sort: s.value })} />
          ))}
        </Section>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[4] }]}>
        <Button label="Reset" variant="secondary" style={{ flex: 1 }} onPress={() => setF({})} />
        <Button label="Show results" style={{ flex: 2 }} onPress={apply} />
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing[3] }}>
      <Text style={styles.section}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5] },
  title: { fontSize: typography.size.xl, fontWeight: '700', color: colors.text },
  section: { fontSize: typography.size.md, fontWeight: '700', color: colors.text },
  hint: { color: colors.textSecondary, fontSize: typography.size.sm },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: spacing[3],
    padding: spacing[5],
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
