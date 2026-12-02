import { forwardRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { AlertCircle, type LucideIcon } from 'lucide-react-native';
import { colors, radius, shadows, spacing, typography } from '@/lib/theme';

/* ------------------------------ Buttons ------------------------------ */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'light';

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon: Icon,
  style,
  accessibilityHint,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const v = buttonVariants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, v.container, (disabled || loading) && styles.disabled, pressed && { opacity: 0.85 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon size={18} color={v.text.color as string} style={{ marginRight: spacing[2] }} /> : null}
          <Text style={[styles.buttonText, v.text]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const buttonVariants: Record<ButtonVariant, { container: ViewStyle; text: { color: string } }> = {
  primary: { container: { backgroundColor: colors.primary }, text: { color: colors.onPrimary } },
  secondary: { container: { backgroundColor: colors.surfaceMuted }, text: { color: colors.text } },
  ghost: { container: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border }, text: { color: colors.text } },
  light: { container: { backgroundColor: colors.surface }, text: { color: colors.text } },
};

export function IconButton({
  icon: Icon,
  onPress,
  label,
  variant = 'light',
  size = 48,
  iconColor,
  style,
}: {
  icon: LucideIcon;
  onPress?: () => void;
  label: string;
  variant?: 'light' | 'primary' | 'muted';
  size?: number;
  iconColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'muted' ? colors.surfaceMuted : colors.surface;
  const fg = iconColor ?? (variant === 'primary' ? colors.onPrimary : colors.text);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
        variant === 'light' && shadows.sm,
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      <Icon size={size * 0.42} color={fg} />
    </Pressable>
  );
}

/* ------------------------------ Chips ------------------------------ */

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected ? styles.chipSelected : styles.chipIdle, pressed && { opacity: 0.85 }]}
    >
      <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.textSecondary }, selected && { fontWeight: '700' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[{ gap: spacing[2], paddingHorizontal: spacing[5] }, style]}
    >
      {children}
    </ScrollView>
  );
}

/* ------------------------------ Inputs ------------------------------ */

export const TextField = forwardRef<TextInputInstance, TextInputProps & { label: string; error?: string }>(function TextField(
  { label, error, style, ...props },
  ref,
) {
  return (
    <View style={{ gap: spacing[1] }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={ref}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        style={[styles.input, error ? { borderColor: colors.danger } : null, style]}
        {...props}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
});

/* ------------------------------ States ------------------------------ */

export function EmptyState({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon: LucideIcon;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.state}>
      <View style={styles.stateIcon}>
        <Icon size={28} color={colors.primary} />
      </View>
      <Text style={styles.stateTitle}>{title}</Text>
      {message ? <Text style={styles.stateMessage}>{message}</Text> : null}
      {action ? <View style={{ marginTop: spacing[4], alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon={AlertCircle}
      title="Something went wrong"
      message={message ?? 'We could not load this right now. Check your connection and try again.'}
      action={onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : undefined}
    />
  );
}

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ backgroundColor: colors.surfaceMuted, borderRadius: radius.md }, style]}
    />
  );
}

export function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: spacing[5], marginBottom: spacing[3] }]}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {actionLabel ? (
        <Pressable accessibilityRole="link" onPress={onAction} hitSlop={8}>
          <Text style={{ color: colors.textSecondary, fontSize: typography.size.sm }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  button: { height: 54, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[5] },
  buttonText: { fontSize: typography.size.md, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  chip: { paddingHorizontal: spacing[5], height: 44, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  chipIdle: { backgroundColor: colors.surfaceMuted },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { fontSize: typography.size.base },
  label: { fontSize: typography.size.sm, fontWeight: '600', color: colors.textSecondary },
  input: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing[4],
    fontSize: typography.size.base,
    color: colors.text,
  },
  error: { color: colors.danger, fontSize: typography.size.sm },
  state: { alignItems: 'center', padding: spacing[8], gap: spacing[2] },
  stateIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[2],
  },
  stateTitle: { fontSize: typography.size.lg, fontWeight: '700', color: colors.text, textAlign: 'center' },
  stateMessage: { fontSize: typography.size.base, color: colors.textSecondary, textAlign: 'center', lineHeight: 21 },
  sectionTitle: { fontSize: typography.size.lg, fontWeight: '700', color: colors.text },
});
