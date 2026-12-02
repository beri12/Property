import { View } from 'react-native';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import { Button, EmptyState } from './ui';
import { spacing } from '@/lib/theme';

export function SignInPrompt({ icon, title, message }: { icon: LucideIcon; title: string; message: string }) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      message={message}
      action={
        <View style={{ gap: spacing[3] }}>
          <Button label="Sign in" onPress={() => router.push('/sign-in')} />
          <Button label="Create an account" variant="secondary" onPress={() => router.push('/sign-up')} />
        </View>
      }
    />
  );
}
