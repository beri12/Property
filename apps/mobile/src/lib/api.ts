import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createApiClient, type TokenStore } from '@estatex/api-client';
import type { AuthTokens } from '@estatex/shared';

const KEY = 'estatex.session';

/**
 * Tokens live in the iOS Keychain / Android Keystore via SecureStore.
 * On web (dev preview only) SecureStore is unavailable, so localStorage is used.
 */
const tokenStore: TokenStore = {
  async get() {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthTokens;
    } catch {
      return null;
    }
  },
  async set(tokens) {
    if (Platform.OS === 'web') {
      if (tokens) globalThis.localStorage?.setItem(KEY, JSON.stringify(tokens));
      else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    if (tokens) await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
    else await SecureStore.deleteItemAsync(KEY);
  },
};

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

let sessionExpiredHandler: (() => void) | undefined;
export const onSessionExpired = (fn: () => void) => {
  sessionExpiredHandler = fn;
};

export const api = createApiClient({
  baseUrl: API_URL,
  tokenStore,
  onSessionExpired: () => sessionExpiredHandler?.(),
});

export { tokenStore };
