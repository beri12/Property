import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { Briefcase, ChevronRight, LogOut, MailWarning, UserRound } from 'lucide-react-native';
import type { OrgRole } from '@estatex/shared';
import { Button } from '@/components/ui';
import { SignInPrompt } from '@/components/SignInPrompt';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, radius, shadows, spacing, TAB_BAR_CLEARANCE, typography } from '@/lib/theme';

const ROLE_LABEL: Record<OrgRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrator',
  AGENCY_MANAGER: 'Agency manager',
  BROKER: 'Broker',
  PROPERTY_MANAGER: 'Property manager',
  DEVELOPER_MANAGER: 'Developer manager',
  FINANCE: 'Finance',
  SALES: 'Sales',
};

export default function Profile() {
  const insets = useSafeAreaInsets();
  const { user, isLoading, signOut } = useAuth();
  const resend = useMutation({ mutationFn: () => api.request<{ ok: true }>('POST', '/auth/email/resend') });

  if (isLoading) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + spacing[10] }}>
        <SignInPrompt
          icon={UserRound}
          title="Your EstateX account"
          message="Save homes, request viewings and manage your agency or listings."
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + spacing[3],
        paddingHorizontal: spacing[5],
        paddingBottom: TAB_BAR_CLEARANCE + insets.bottom,
        gap: spacing[5],
      }}
    >
      <Text accessibilityRole="header" style={styles.h1}>
        Profile
      </Text>

      <View style={[styles.card, shadows.sm, { flexDirection: 'row', alignItems: 'center', gap: spacing[3] }]}>
        <View style={styles.avatar}>
          <Text style={styles.initials}>
            {user.firstName[0]}
            {user.lastName[0]}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>
            {user.firstName} {user.lastName}
          </Text>
          <Text style={styles.muted}>{user.email}</Text>
        </View>
      </View>

      {!user.emailVerified ? (
        <View style={[styles.card, { backgroundColor: '#FFF6E5', gap: spacing[2] }]}>
          <View style={{ flexDirection: 'row', gap: spacing[2], alignItems: 'center' }}>
            <MailWarning size={18} color={colors.warning} />
            <Text style={{ fontWeight: '700', color: colors.text }}>Verify your email</Text>
          </View>
          <Text style={styles.muted}>Check your inbox for the verification link.</Text>
          <Button
            label={resend.isSuccess ? 'Link sent' : 'Resend link'}
            variant="light"
            disabled={resend.isSuccess}
            loading={resend.isPending}
            onPress={() => resend.mutate()}
          />
        </View>
      ) : null}

      <View style={{ gap: spacing[3] }}>
        <Text style={styles.section}>Workspaces</Text>
        {user.memberships.length ? (
          user.memberships.map((m) => (
            <Pressable
              key={m.organizationId}
              accessibilityRole="button"
              onPress={() =>
                Alert.alert(
                  m.organizationName,
                  'The mobile workspace dashboard is coming in the next release. Manage listings from the web workspace for now.',
                )
              }
              style={[styles.card, shadows.sm, styles.rowItem]}
            >
              <Briefcase size={20} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{m.organizationName}</Text>
                <Text style={styles.muted}>{ROLE_LABEL[m.role]}</Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} />
            </Pressable>
          ))
        ) : (
          <Text style={styles.muted}>You are not part of an agency, developer or property management workspace yet.</Text>
        )}
      </View>

      <Button
        label="Sign out"
        variant="ghost"
        icon={LogOut}
        onPress={() =>
          Alert.alert('Sign out?', undefined, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
          ])
        }
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: typography.size.xl, fontWeight: '600', color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing[4] },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#fff', fontSize: typography.size.lg, fontWeight: '700' },
  name: { fontSize: typography.size.md, fontWeight: '600', color: colors.text },
  muted: { color: colors.textSecondary, fontSize: typography.size.sm },
  section: { fontSize: typography.size.lg, fontWeight: '600', color: colors.text },
});
