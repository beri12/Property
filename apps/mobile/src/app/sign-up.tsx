import { Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { z } from 'zod';
import { registerSchema } from '@estatex/shared';
import { Button, Chip } from '@/components/ui';
import { FormError, FormField, FormSheet } from '@/components/form';
import { useAuth } from '@/lib/auth';
import { colors, spacing, typography } from '@/lib/theme';

const COUNTRIES = [
  { code: 'ET', label: 'Ethiopia' },
  { code: 'AE', label: 'UAE' },
  { code: 'GB', label: 'UK' },
  { code: 'IE', label: 'Ireland' },
] as const;

export default function SignUp() {
  const { signUp } = useAuth();
  const { control, handleSubmit, setValue } = useForm<z.input<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { countryCode: 'ET', locale: 'en' },
  });
  const country = useWatch({ control, name: 'countryCode' });
  const mutation = useMutation({ mutationFn: signUp, onSuccess: () => router.back() });

  return (
    <FormSheet title="Create your account" subtitle="We'll email you a link to verify your address.">
      <View style={{ flexDirection: 'row', gap: spacing[3] }}>
        <View style={{ flex: 1 }}>
          <FormField control={control} name="firstName" label="First name" autoComplete="given-name" />
        </View>
        <View style={{ flex: 1 }}>
          <FormField control={control} name="lastName" label="Last name" autoComplete="family-name" />
        </View>
      </View>
      <FormField control={control} name="email" label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <FormField
        control={control}
        name="password"
        label="Password"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <Text style={{ color: colors.textMuted, fontSize: typography.size.xs, marginTop: -spacing[2] }}>
        At least 10 characters with a letter and a number.
      </Text>

      <Text style={{ fontWeight: '600', color: colors.textSecondary }}>Country</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
        {COUNTRIES.map((c) => (
          <Chip key={c.code} label={c.label} selected={country === c.code} onPress={() => setValue('countryCode', c.code)} />
        ))}
      </View>

      <FormError error={mutation.error} />
      <Button label="Create account" loading={mutation.isPending} onPress={handleSubmit((v) => mutation.mutate(v))} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing[1] }}>
        <Text style={{ color: colors.textSecondary }}>Already have an account?</Text>
        <Link href="/sign-in" replace style={{ color: colors.primary, fontWeight: '700' }}>
          Sign in
        </Link>
      </View>
    </FormSheet>
  );
}
