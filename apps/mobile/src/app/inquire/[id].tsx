import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2 } from 'lucide-react-native';
import { z } from 'zod';
import { createInquirySchema } from '@estatex/shared';
import { Button, Chip, EmptyState } from '@/components/ui';
import { FormError, FormField, FormSheet } from '@/components/form';
import { useProperty } from '@/hooks/useProperties';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { colors, spacing, typography } from '@/lib/theme';

type FormInput = z.input<typeof createInquirySchema>;

/** Next 7 days at 10:00 / 14:00 / 17:00 local time as quick viewing slots. */
function viewingSlots() {
  const slots: { label: string; iso: string }[] = [];
  const now = new Date();
  for (let d = 1; d <= 6 && slots.length < 9; d++) {
    for (const h of [10, 14, 17]) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h);
      slots.push({ label: t.toLocaleString(undefined, { weekday: 'short', day: 'numeric', hour: 'numeric' }), iso: t.toISOString() });
    }
  }
  return slots.slice(0, 9);
}

export default function Inquire() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const property = useProperty(id);
  const qc = useQueryClient();
  const [slots] = useState(viewingSlots);

  const { control, handleSubmit, setValue } = useForm<FormInput>({
    resolver: zodResolver(createInquirySchema),
    defaultValues: { message: property.data ? `Hello, I'm interested in "${property.data.title}". Is it available for a viewing?` : '' },
  });
  const selectedSlot = useWatch({ control, name: 'preferredViewingAt' });

  const send = useMutation({
    mutationFn: (values: FormInput) => api.properties.inquire(id, values),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inquiries'] }),
  });

  if (send.isSuccess) {
    return (
      <FormSheet title="Request sent">
        <EmptyState
          icon={CalendarCheck2}
          title="The agent has your request"
          message="You'll hear back by email or phone. You can track it under Messages."
          action={<Button label="Done" onPress={() => router.back()} />}
        />
      </FormSheet>
    );
  }

  return (
    <FormSheet title="Schedule a viewing" subtitle={property.data?.title}>
      <Text style={{ fontWeight: '600', color: colors.text, fontSize: typography.size.md }}>Preferred time (optional)</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
        {slots.map((s) => (
          <Chip
            key={s.iso}
            label={s.label}
            selected={selectedSlot === s.iso}
            onPress={() => setValue('preferredViewingAt', selectedSlot === s.iso ? undefined : s.iso)}
          />
        ))}
      </View>

      <FormField
        control={control}
        name="message"
        label="Message"
        multiline
        numberOfLines={4}
        style={{ height: 120, paddingTop: 14, textAlignVertical: 'top' }}
      />

      {!user ? (
        <>
          <FormField control={control} name="name" label="Your name" autoComplete="name" />
          <FormField control={control} name="email" label="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <FormField
            control={control}
            name="phone"
            label="Phone (international format)"
            keyboardType="phone-pad"
            placeholder="+251911234567"
            autoComplete="tel"
          />
          <Text style={{ color: colors.textSecondary, fontSize: typography.size.sm }}>
            Give an email or a phone number so the agent can reply.
          </Text>
        </>
      ) : null}

      <FormError error={send.error} />
      <Button label="Send request" loading={send.isPending} onPress={handleSubmit((v) => send.mutate(v))} />
    </FormSheet>
  );
}
