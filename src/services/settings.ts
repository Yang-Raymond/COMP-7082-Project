// Per-account app settings. Distance units are kept on this phone (SecureStore, or localStorage in the browser).
// Notification preferences live on the server (it decides who gets a push), so the server copy is the source of
// truth. A copy is also saved on the phone so the Settings screen has something to show before the server answers.
// A shared in-memory store lets every screen see the current notification preferences.
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { authedApi } from '../auth/auth';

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

// These match the column defaults of notification_prefs on the server
export const DEFAULT_SETTINGS: Settings = {
  units: 'km',
  notifications: { newChallenges: true, recordTaken: true, expiringSoon: false, friendRequests: true },
};

const key = (userId: number) => `ghostracer_settings_${userId}`;
const ls = () => (globalThis as any).localStorage as Storage | undefined;

/** Reads the settings saved on this phone (units, plus the cached notification preferences). Never throws. */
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

/** Saves the settings on this phone: the units, and a copy of the notification preferences as a cache. */
export async function saveSettings(userId: number, settings: Settings): Promise<void> {
  try {
    const raw = JSON.stringify(settings);
    if (Platform.OS === 'web') ls()?.setItem(key(userId), raw);
    else await SecureStore.setItemAsync(key(userId), raw);
  } catch {

  }
}

let currentPrefs: NotificationPrefs = DEFAULT_SETTINGS.notifications;
const listeners = new Set<() => void>();

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const getNotificationPrefs = (): NotificationPrefs => currentPrefs;

/** Replaces the shared notification preferences and re-renders everything that reads them. */
export function setNotificationPrefs(prefs: NotificationPrefs) {
  const same = (Object.keys(prefs) as (keyof NotificationPrefs)[]).every((k) => prefs[k] === currentPrefs[k]);
  if (same) return;
  currentPrefs = prefs;
  listeners.forEach((l) => l());
}

/** Re-renders the component when any notification preference changes. */
export function useNotificationPrefs(): NotificationPrefs {
  return useSyncExternalStore(subscribe, getNotificationPrefs, getNotificationPrefs);
}

/** Keeps only the four known preference fields, as booleans, from whatever the server answered. */
function cleanPrefs(raw: Partial<NotificationPrefs>): NotificationPrefs {
  const d = DEFAULT_SETTINGS.notifications;
  const pick = (k: keyof NotificationPrefs) => (typeof raw[k] === 'boolean' ? (raw[k] as boolean) : d[k]);
  return {
    newChallenges: pick('newChallenges'),
    recordTaken: pick('recordTaken'),
    expiringSoon: pick('expiringSoon'),
    friendRequests: pick('friendRequests'),
  };
}

/** Sends changed notification preferences to the server (a partial set is fine). Throws if the request fails. */
export async function saveNotificationPrefs(patch: Partial<NotificationPrefs>): Promise<NotificationPrefs> {
  return cleanPrefs(await authedApi<NotificationPrefs>('/account/notifications', patch));
}

/**
 * Loads this account's notification preferences into the shared store: first the copy saved on the phone (so the
 * screen has values straight away), then the server's, which replaces it and refreshes the phone's copy.
 * If the server can't be reached the cached copy stays. Returns the preferences now in the store. Never throws.
 */
export async function refreshNotificationPrefs(userId: number): Promise<NotificationPrefs> {
  const cached = (await getSettings(userId)).notifications;
  setNotificationPrefs(cached);
  try {
    const fromServer = cleanPrefs(await authedApi<NotificationPrefs>('/account/notifications'));
    setNotificationPrefs(fromServer);
    const saved = await getSettings(userId);
    await saveSettings(userId, { ...saved, notifications: fromServer });
    return fromServer;
  } catch (e) {
    console.warn('[settings] could not load notification preferences', e);
    return cached;
  }
}
