import { Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { z } from 'zod';
import { loginSchema } from '@estatex/shared';
import { Button } from '@/components/ui';
import { FormError, FormField, FormSheet } from '@/components/form';
import { useAuth } from '@/lib/auth';
import { colors, spacing } from '@/lib/theme';

export default function SignIn() {
  const { signIn } = useAuth();
  const { control, handleSubmit } = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const mutation = useMutation({ mutationFn: signIn, onSuccess: () => router.back() });

  return (
    <FormSheet title="Welcome back" subtitle="Sign in to save homes, track viewings and manage your listings.">
      <FormField
        control={control}
        name="email"
        label="Email"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <FormField
        control={control}
        name="password"
        label="Password"
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
      />
      <Link href="/forgot-password" style={{ color: colors.primary, fontWeight: '600', alignSelf: 'flex-end' }}>
        Forgot password?
      </Link>
      <FormError error={mutation.error} />
      <Button label="Sign in" loading={mutation.isPending} onPress={handleSubmit((v) => mutation.mutate(v))} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing[1] }}>
        <Text style={{ color: colors.textSecondary }}>New to EstateX?</Text>
        <Link href="/sign-up" replace style={{ color: colors.primary, fontWeight: '700' }}>
          Create an account
        </Link>
      </View>
    </FormSheet>
  );
}
