// Per-account app settings kept on this phone: distance units and which notifications you want.
// Uses expo-secure-store (already installed for login) on the phone and localStorage in the browser.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type Units = 'km' | 'mi';

export interface NotificationPrefs {
  /** A friend challenges you. */
  newChallenges: boolean;
  /** Someone beats your time on a route. */
  recordTaken: boolean;
  /** 6 hours before a challenge ends. */
  expiringSoon: boolean;
  friendRequests: boolean;
}

export interface Settings {
  units: Units;
  notifications: NotificationPrefs;
}

export const DEFAULT_SETTINGS: Settings = {
  units: 'km',
  notifications: { newChallenges: true, recordTaken: true, expiringSoon: false, friendRequests: true },
};

const key = (userId: number) => `ghostracer_settings_${userId}`;
const ls = () => (globalThis as any).localStorage as Storage | undefined;

export async function getSettings(userId: number): Promise<Settings> {
  try {
    const raw = Platform.OS === 'web' ? (ls()?.getItem(key(userId)) ?? null) : await SecureStore.getItemAsync(key(userId));
    const saved = raw ? JSON.parse(raw) : {};
    return {
      units: saved.units === 'mi' ? 'mi' : 'km',
      // Anything missing falls back to the default, so a newer app can add a toggle without breaking old saves
      notifications: { ...DEFAULT_SETTINGS.notifications, ...(saved.notifications ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(userId: number, settings: Settings): Promise<void> {
  try {
    const raw = JSON.stringify(settings);
    if (Platform.OS === 'web') ls()?.setItem(key(userId), raw);
    else await SecureStore.setItemAsync(key(userId), raw);
  } catch {
    /* a setting that didn't save isn't worth an error screen */
  }
}