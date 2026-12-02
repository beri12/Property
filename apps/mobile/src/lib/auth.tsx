import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, RegisterInput, UserDto } from '@estatex/shared';
import { api, onSessionExpired, tokenStore } from './api';

interface AuthState {
  user: UserDto | null;
  /** True until the stored session has been checked. */
  isLoading: boolean;
  signIn: (input: LoginInput) => Promise<UserDto>;
  signUp: (input: RegisterInput) => Promise<UserDto>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);
export const meQueryKey = ['me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const me = useQuery({
    queryKey: meQueryKey,
    queryFn: async () => ((await tokenStore.get()) ? api.me.get() : null),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const clearSession = useCallback(() => {
    qc.setQueryData(meQueryKey, null);
    // User-specific data (favourites, inquiries) must not leak between accounts.
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
  }, [qc]);

  useEffect(() => onSessionExpired(clearSession), [clearSession]);

  const value = useMemo<AuthState>(
    () => ({
      user: me.data ?? null,
      isLoading: me.isPending,
      signIn: async (input) => {
        const { user } = await api.auth.login(input);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
        qc.setQueryData(meQueryKey, user);
        return user;
      },
      signUp: async (input) => {
        const { user } = await api.auth.register(input);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
        qc.setQueryData(meQueryKey, user);
        return user;
      },
      signOut: async () => {
        await api.auth.logout();
        clearSession();
      },
    }),
    [me.data, me.isPending, qc, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
