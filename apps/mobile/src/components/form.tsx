import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { ApiError } from '@estatex/api-client';
import { IconButton, TextField } from './ui';
import { colors, radius, spacing, typography } from '@/lib/theme';
import type { TextInputProps } from 'react-native';

/** Modal sheet layout with close button and keyboard handling. */
export function FormSheet({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing[5], paddingBottom: insets.bottom + spacing[8], gap: spacing[4] }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: spacing[1] }}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <IconButton
            icon={X}
            label="Close"
            variant="muted"
            size={40}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          />
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function FormField<T extends FieldValues>({
  control,
  name,
  label,
  ...input
}: { control: Control<T>; name: FieldPath<T>; label: string } & Omit<TextInputProps, 'value' | 'onChangeText'>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          label={label}
          value={field.value == null ? '' : String(field.value)}
          onChangeText={(v) => field.onChange(v === '' ? undefined : v)}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
          {...input}
        />
      )}
    />
  );
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const message =
    error instanceof ApiError
      ? error.message
      : error instanceof TypeError
        ? 'Cannot reach EstateX. Check your connection.'
        : 'Something went wrong. Please try again.';
  return (
    <View style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Text style={{ color: colors.danger }}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: typography.size['2xl'], fontWeight: '700', color: colors.text },
  subtitle: { fontSize: typography.size.base, color: colors.textSecondary, lineHeight: 21 },
  error: { backgroundColor: '#FBEAEA', padding: spacing[3], borderRadius: radius.md },
});
