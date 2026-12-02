import { router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react-native';
import type { z } from 'zod';
import { requestPasswordResetSchema } from '@estatex/shared';
import { Button, EmptyState } from '@/components/ui';
import { FormError, FormField, FormSheet } from '@/components/form';
import { api } from '@/lib/api';

export default function ForgotPassword() {
  const { control, handleSubmit } = useForm<z.input<typeof requestPasswordResetSchema>>({
    resolver: zodResolver(requestPasswordResetSchema),
  });
  const mutation = useMutation({ mutationFn: (email: string) => api.auth.requestPasswordReset(email) });

  if (mutation.isSuccess) {
    return (
      <FormSheet title="Check your email">
        <EmptyState
          icon={MailCheck}
          title="Reset link sent"
          message="If an account exists for that address, you'll receive a link to choose a new password. It expires in one hour."
          action={<Button label="Back to sign in" onPress={() => router.back()} />}
        />
      </FormSheet>
    );
  }

  return (
    <FormSheet title="Forgot password" subtitle="Enter your email and we'll send you a reset link.">
      <FormField control={control} name="email" label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <FormError error={mutation.error} />
      <Button label="Send reset link" loading={mutation.isPending} onPress={handleSubmit((v) => mutation.mutate(v.email))} />
    </FormSheet>
  );
}
