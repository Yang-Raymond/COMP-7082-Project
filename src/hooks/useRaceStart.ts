// Pre-race start gate: tells the race screen how far the user is from the route's start point and
// starts the shared 3-2-1-GO countdown once they are standing on it. Opens no GPS watch of its own.
import { useEffect, useMemo, useRef } from 'react';
import { haversineDistance } from '../services/distance';
import type { LatLng } from '../types/map';
import { COUNTDOWN_FROM, useCountdown, type CountdownValue } from './useCountdown';

export { COUNTDOWN_FROM };

/** Distance (m) within which the countdown begins. */
export const START_RADIUS_M = 5;
/** Distance (m) beyond which a running countdown cancels; larger than the start radius so GPS jitter at the edge doesn't flicker it. */
export const CANCEL_RADIUS_M = 7;

interface Options {
  /** Route start point, or null when the route has no points (gate never opens). */
  start: LatLng | null;
  /** Latest known user position. */
  position: LatLng | null;
  /** True only when `position` is a live GPS fix (cached positions can't start a race). */
  isLive: boolean;
  /** Gate is active only while true (i.e. before the race has started). */
  enabled: boolean;
  /** Called exactly once when the countdown reaches GO. */
  onGo: () => void;
}

/**
 * Owns the pre-race gate. Returns `distanceM` to the start (null without a position) and
 * `countdown` (3, 2, 1, 0 for GO, or null when not counting). The countdown starts automatically when a
 * live fix is within START_RADIUS_M and cancels if the fix is lost or drifts past CANCEL_RADIUS_M (GO can
 * no longer be cancelled). `onGo` is called once at GO. Disabling the gate cancels and hides a 3/2/1
 * countdown, but the GO step stays visible: starting the race makes the gate disabled, and GO must still
 * show for its second.
 */
export function useRaceStart({ start, position, isLive, enabled, onGo }: Options): {
  distanceM: number | null;
  countdown: CountdownValue;
} {
  // Set once GO has fired so the still-in-range user can't immediately restart the countdown.
  const firedRef = useRef(false);

  const cd = useCountdown({
    onGo: () => {
      firedRef.current = true;
      onGo();
    },
  });
  const { count, start: startCountdown, cancel: cancelCountdown } = cd;

  const distanceM = useMemo(
    () => (start && position ? haversineDistance(position, start) : null),
    [start, position]
  );

  // Gate: opens the countdown when in range, cancels a 3/2/1 countdown when out of range / no live fix / disabled.
  // Once GO is showing nothing here touches it (cancel ignores GO and the start branch needs a null count), so
  // the recorder starting (which disables the gate) can't cut GO short or restart the countdown.
  useEffect(() => {
    if (!enabled) {
      firedRef.current = false;
      cancelCountdown();
      return;
    }
    const live = isLive && distanceM !== null;
    if (count === null) {
      if (!firedRef.current && live && distanceM <= START_RADIUS_M) startCountdown();
    } else if (count > 0 && (!live || distanceM > CANCEL_RADIUS_M)) {
      cancelCountdown();
    }
  }, [enabled, isLive, distanceM, count, startCountdown, cancelCountdown]);

  // A stale 3/2/1 never shows while the gate is disabled, but GO always does.
  const countdown: CountdownValue = count === 0 || enabled ? count : null;

  return { distanceM, countdown };
}
