import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { House } from 'lucide-react-native';
import { brand } from '@estatex/ui-tokens';
import { Button } from '@/components/ui';
import { PropertyImage } from '@/components/property';
import { useFeaturedProperties } from '@/hooks/useProperties';
import { ONBOARDED_KEY, prefs } from '@/lib/prefs';
import { colors, radius, spacing, typography } from '@/lib/theme';

/**
 * Welcome / onboarding. The hero uses the cover photo of a real featured
 * listing when the API is reachable, otherwise a branded backdrop.
 */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const featured = useFeaturedProperties();
  const hero = featured.data?.[0]?.coverImage;

  const start = async () => {
    await prefs.set(ONBOARDED_KEY, '1');
    router.replace('/(tabs)');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.primary }}>
      <PropertyImage uri={hero?.url} alt={hero?.alt} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={['rgba(248,246,240,0.95)', 'rgba(248,246,240,0)', 'rgba(60,97,69,0.55)', colors.primary]}
        locations={[0, 0.3, 0.62, 0.86]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.logo, { marginTop: insets.top + spacing[6] }]} accessibilityRole="header">
        <House size={30} color={colors.primary} />
        <Text style={styles.logoText}>{brand.name}</Text>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing[6] }]}>
        <Text style={styles.kicker}>Welcome to Your</Text>
        <Text style={styles.headline}>Perfect Home</Text>
        <Text style={styles.sub}>Buy, rent and discover verified properties across Ethiopia, the UK, Ireland and the UAE.</Text>
        <Button label="Start Your Visit" variant="light" onPress={start} style={{ marginTop: spacing[6] }} />
        <Button
          label="I already have an account"
          variant="ghost"
          onPress={async () => {
            await prefs.set(ONBOARDED_KEY, '1');
            router.replace('/(tabs)');
            router.push('/sign-in');
          }}
          style={{ marginTop: spacing[3], borderColor: 'rgba(255,255,255,0.4)' }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[6] },
  logoText: { fontSize: typography.size['2xl'], fontWeight: '700', color: colors.primary },
  bottom: { marginTop: 'auto', paddingHorizontal: spacing[6] },
  kicker: { color: '#fff', fontSize: typography.size['2xl'], fontWeight: '400' },
  headline: { color: '#fff', fontSize: typography.size['4xl'], fontWeight: '700', letterSpacing: -0.5 },
  sub: { color: 'rgba(255,255,255,0.85)', fontSize: typography.size.base, marginTop: spacing[2], lineHeight: 21, borderRadius: radius.md },
});
