// Reads and updates the signed-in person's settings. Any screen can use it, e.g. to show miles instead of km.
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, getSettings, saveSettings, type NotificationPrefs, type Settings } from '../services/settings';
import { setUnits } from '../services/units';

type Patch = { units?: Settings['units']; notifications?: Partial<NotificationPrefs> };

export function useSettings(userId: number) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const latest = useRef(settings);

  useEffect(() => {
    let live = true;
    getSettings(userId).then((s) => {
      if (!live) return;
      latest.current = s;
      setSettings(s);
      setUnits(s.units);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  const update = useCallback(
    (patch: Patch) => {
      const next: Settings = {
        units: patch.units ?? latest.current.units,
        notifications: { ...latest.current.notifications, ...patch.notifications },
      };
      latest.current = next;
      setSettings(next);
      setUnits(next.units); // every screen's distances switch right away
      saveSettings(userId, next);
    },
    [userId]
  );

  return { settings, update };
}