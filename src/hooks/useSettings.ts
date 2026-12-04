// Reads and updates the signed-in person's settings. Any screen can use it, e.g. to show miles instead of km.
// Units are saved on the phone; notification preferences are saved on the server (and mirrored into the shared
// store in services/settings.ts so other parts of the app, like AppShell, see changes straight away).
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  getSettings,
  refreshNotificationPrefs,
  saveNotificationPrefs,
  saveSettings,
  setNotificationPrefs,
  type NotificationPrefs,
  type Settings,
} from '../services/settings';
import { setUnits } from '../services/units';

type Patch = { units?: Settings['units']; notifications?: Partial<NotificationPrefs> };

export function useSettings(userId: number) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(settings);

  // Load the units from the phone, then the notification preferences (phone copy first, then the server's)
  useEffect(() => {
    let live = true;
    getSettings(userId).then((s) => {
      if (!live) return;
      latest.current = s;
      setSettings(s);
      setUnits(s.units);
    });
    refreshNotificationPrefs(userId).then((notifications) => {
      if (!live) return;
      latest.current = { ...latest.current, notifications };
      setSettings(latest.current);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  /**
   * Applies a change. Units switch immediately and are saved on the phone. Notification changes also show
   * immediately (in this screen and in the shared store), then are sent to the server. If that fails, only the
   * fields that were just changed go back to their previous values and `error` explains why.
   */
  const update = useCallback(
    (patch: Patch) => {
      const prev = latest.current;
      const next: Settings = {
        units: patch.units ?? prev.units,
        notifications: { ...prev.notifications, ...patch.notifications },
      };
      latest.current = next;
      setSettings(next);
      setUnits(next.units); 
      setNotificationPrefs(next.notifications);
      saveSettings(userId, next);
      setError(null);

      if (!patch.notifications) return;
      saveNotificationPrefs(patch.notifications).catch((e) => {
        const reverted = { ...latest.current.notifications };
        for (const k of Object.keys(patch.notifications!) as (keyof NotificationPrefs)[]) reverted[k] = prev.notifications[k];
        latest.current = { ...latest.current, notifications: reverted };
        setSettings(latest.current);
        setNotificationPrefs(reverted);
        saveSettings(userId, latest.current);
        setError(e instanceof Error && e.message ? e.message : "Couldn't save that notification setting.");
      });
    },
    [userId]
  );

  return { settings, update, error };
}
