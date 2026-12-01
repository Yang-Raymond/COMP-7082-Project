// Push notifications on iOS and Android (expo-notifications). Remote pushes (new challenge, record taken, friend
// request) are sent by the server to this phone's Expo push token, which we register with the server after login
// and remove on log out. "Expiring soon" is not sent by the server: it is a local notification the phone schedules
// 6 hours before each To race challenge ends. The browser version of this file does nothing.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { authedApi, onBeforeSignOut } from '../auth/auth';
import type { ToRaceChallenge } from '../types/challenge';

/** What a notification carries so tapping it can open the right tab. */
export interface PushPayload {
  type: 'challenge' | 'record' | 'friendRequest' | 'expiring';
  routeId?: string;
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

const TOKEN_KEY = 'ghostracer_push_token';
const REMINDER_PREFIX = 'expiring-';
const REMINDER_LEAD_MS = 6 * 60 * 60 * 1000;
const CLEANUP_TIMEOUT_MS = 4_000;
const CHANNEL_ID = 'default';

// Show alerts even while the app is open
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Whether this phone lets the app show notifications. */
export async function getPushPermission(): Promise<PushPermission> {
  try {
    if (!Device.isDevice) return 'unavailable';
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
  } catch {
    return 'unavailable';
  }
}

/**
 * Gets this phone ready for pushes: creates the Android channel, asks permission, gets the Expo push token, sends it to
 * the server and remembers it so it can be removed on log out. Only works on a real device. Never throws.
 */
export async function registerForPush(): Promise<void> {
  try {
    if (!Device.isDevice) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Default',
        importance: AndroidImportance.DEFAULT,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.warn('[notifications] no EAS projectId in app.json, cannot get a push token');
      return;
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await authedApi('/account/push-token', { token, platform: Platform.OS });
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } catch (e) {
    console.warn('[notifications] could not register for push', e);
  }
}

/** Tells the server to stop sending pushes to this phone's remembered token. Needs the login token, so it must
 *  run before signOut() deletes it (see onBeforeSignOut below). Never throws. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    if (!token) return;
    await authedApi('/account/push-token/delete', { token });
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch (e) {
    console.warn('[notifications] could not unregister push token', e);
  }
}

/** Cancels every scheduled "expiring soon" reminder. */
async function cancelReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(REMINDER_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

/**
 * Makes the scheduled reminders match the To race list: cancels all existing "expiring-" reminders, then, when
 * `enabled`, schedules one per challenge for 6 hours before it ends. Challenges with no deadline, or whose
 * reminder time has already passed, get none. Never throws.
 * Calls run one after another (queued on `syncQueue`), so a slow "on" sync can't reschedule reminders after a
 * later "off" sync has cancelled them.
 */
export function syncExpiringReminders(toRace: ToRaceChallenge[], enabled: boolean): Promise<void> {
  syncQueue = syncQueue.then(() => runReminderSync(toRace, enabled));
  return syncQueue;
}

let syncQueue: Promise<void> = Promise.resolve();

/** One cancel-then-schedule pass for syncExpiringReminders. Catches its own errors so the queue never breaks. */
async function runReminderSync(toRace: ToRaceChallenge[], enabled: boolean): Promise<void> {
  try {
    await cancelReminders();
    if (!enabled || Platform.OS === 'web') return;
    const now = Date.now();
    for (const c of toRace) {
      if (c.expiresAt == null) continue;
      const at = c.expiresAt - REMINDER_LEAD_MS;
      if (at <= now) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: `${REMINDER_PREFIX}${c.id}`,
        content: {
          title: 'Challenge ending soon',
          body: `${c.sender}'s challenge on ${c.route.name} ends in 6 hours`,
          data: { type: 'expiring', routeId: c.route.id } satisfies PushPayload,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
      });
    }
  } catch (e) {
    console.warn('[notifications] could not schedule reminders', e);
  }
}

/** Log out cleanup: removes this phone's push token from the server and cancels the reminders, so the next
 *  person on a shared phone doesn't get this account's notifications. Gives up after a few seconds. Never throws. */
export async function cleanupOnSignOut(): Promise<void> {
  try {
    await Promise.race([
      Promise.all([unregisterPush(), cancelReminders()]),
      new Promise<void>((resolve) => setTimeout(resolve, CLEANUP_TIMEOUT_MS)),
    ]);
  } catch {
    /* logging out matters more than cleaning up */
  }
}

// Every log out path (Settings, delete account) goes through signOut(), which runs this while still logged in
onBeforeSignOut(cleanupOnSignOut);

const isPayload = (d: unknown): d is PushPayload =>
  typeof d === 'object' && d !== null && typeof (d as PushPayload).type === 'string';

/**
 * Listens for notification events. `onOpen` runs when the person taps a notification, including the one that
 * launched the app (checked once on subscribe); `onReceive` runs when one arrives while the app is open.
 * Returns a function that stops listening.
 */
export function subscribeToNotifications(handlers: {
  onOpen: (payload: PushPayload) => void;
  onReceive: () => void;
}): () => void {
  const open = (response: Notifications.NotificationResponse) => {
    const data = response.notification.request.content.data;
    if (isPayload(data)) handlers.onOpen(data);
  };
  const tapSub = Notifications.addNotificationResponseReceivedListener((r) => {
    open(r);
    Notifications.clearLastNotificationResponse();
  });
  const recvSub = Notifications.addNotificationReceivedListener(() => handlers.onReceive());

  const launched = Notifications.getLastNotificationResponse();
  if (launched) {
    open(launched);
    Notifications.clearLastNotificationResponse();
  }
  return () => {
    tapSub.remove();
    recvSub.remove();
  };
}
