import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** Tiny non-sensitive preference store (onboarding flag, last country). */
export const prefs = {
  async get(key: string): Promise<string | null> {
    return Platform.OS === 'web' ? (globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
    else await SecureStore.setItemAsync(key, value);
  },
};

export const ONBOARDED_KEY = 'estatex.onboarded';
