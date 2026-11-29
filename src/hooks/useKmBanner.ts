// Per-kilometre ahead/behind banner for races: each time the user's covered distance passes a whole
// kilometre, produces a banner comparing them with the ghost and hides it again after BANNER_MS.
// Pure state + timers no GPS watch or UI.
import { useEffect, useRef, useState } from 'react';
import { formatDelta } from '../services/format';

/** How long (ms) the banner stays visible. */
export const BANNER_MS = 5_000;

/** Which ahead/behind banner to draw, and its text. */
export interface KmBanner {
  variant: 'ahead' | 'behind';
  title: string;
  subtitle: string;
  value: string;
}

interface Options {
  /** Distance (m) the user has covered in this race. */
  distanceM: number;
  /** User time minus ghost time (ms) at the user's position, negative = ahead. Null before the first fix. */
  deltaMs: number | null;
  /** Ghost owner's name for the title. */
  ghostName: string;
  /** Banner is produced only while true */
  active: boolean;
}

/**
 * Returns the banner to show, or null. The first time `distanceM` reaches each whole km while active (and a
 * delta is known), it shows "Ahead of <name> · Hold this pace" (deltaMs <= 0) or "Behind <name> · Speed up a bit"
 * with the signed gap from formatDelta. A ref remembers the last km announced so each km shows once. The
 * latest delta/name are read through a ref so the effect only reacts to the km changing. The ref is kept
 * while inactive (a pause must not re-announce the km), and the banner is simply hidden while not `active`.
 * A separate effect owns the hide timer, so it is cleared on every banner change and on unmount (strict-mode safe).
 */
export function useKmBanner({ distanceM, deltaMs, ghostName, active }: Options): KmBanner | null {
  const [banner, setBanner] = useState<KmBanner | null>(null);
  const shownKmRef = useRef(0);
  const latestRef = useRef({ deltaMs, ghostName });
  const km = Math.floor(distanceM / 1000);

  useEffect(() => {
    latestRef.current = { deltaMs, ghostName };
  }, [deltaMs, ghostName]);

  useEffect(() => {
    if (!active) return;
    const { deltaMs: d, ghostName: name } = latestRef.current;
    if (km < 1 || km <= shownKmRef.current || d === null) return;
    shownKmRef.current = km;
    setBanner(
      d <= 0
        ? { variant: 'ahead', title: `Ahead of ${name}`, subtitle: 'Hold this pace', value: formatDelta(d) }
        : { variant: 'behind', title: `Behind ${name}`, subtitle: 'Speed up a bit', value: formatDelta(d) }
    );
  }, [km, active]);

  // Hide timer: one timeout per banner, cleared when the banner changes or the screen unmounts.
  useEffect(() => {
    if (!banner) return;
    const id = setTimeout(() => setBanner(null), BANNER_MS);
    return () => clearTimeout(id);
  }, [banner]);

  return active ? banner : null;
}
