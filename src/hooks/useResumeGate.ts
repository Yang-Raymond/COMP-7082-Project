// Resume gate for paused runs and races: takes the spot where the recorded path stops and only lets the user
// resume once a live fix puts them back within RESUME_RADIUS_M of it, so a gap in the track can't be skipped by
// walking away. Opens no GPS watch of its own. It reads the app-wide position.
import { useEffect, useRef, useState } from 'react';
import { haversineDistance } from '../services/distance';
import type { LatLng } from '../types/map';
import type { RecorderStatus } from './useRouteRecorder';

/** Distance (m) from the pause point within which resuming is allowed. */
export const RESUME_RADIUS_M = 5;

interface Options {
  /** Recorder status; the pause point is captured when it becomes 'paused' and cleared otherwise. */
  status: RecorderStatus;
  /** Latest known user position. */
  position: LatLng | null;
  /** True only when `position` is a live GPS fix. */
  isLive: boolean;
  /** Last recorded point, i.e. where the recorded path stops. Null if nothing was recorded yet. */
  lastPoint: LatLng | null;
}

/**
 * Returns `canResume` and `distanceM` (how far the user is from the pause point, null when unknown).
 * On the switch to 'paused' the last recorded point is remembered (a ref keeps the latest value without
 * re-running the capture on every fix). Leaving 'paused' forgets it. Until it is captured, resuming is
 * blocked. With no recorded point there is nothing to compare, so resuming is allowed. Otherwise resuming
 * needs a live fix within RESUME_RADIUS_M of that point. Outside 'paused' it always reports `canResume: true`.
 */
export function useResumeGate({ status, position, isLive, lastPoint }: Options): { canResume: boolean; distanceM: number | null } {
  const [pause, setPause] = useState<{ point: LatLng | null } | null>(null);
  const lastPointRef = useRef(lastPoint);

  useEffect(() => {
    lastPointRef.current = lastPoint;
  }, [lastPoint]);

  useEffect(() => {
    setPause(status === 'paused' ? { point: lastPointRef.current } : null);
  }, [status]);

  if (status !== 'paused') return { canResume: true, distanceM: null };
  if (pause === null) return { canResume: false, distanceM: null };
  if (pause.point === null) return { canResume: true, distanceM: null };
  const distanceM = position ? haversineDistance(position, pause.point) : null;
  return { canResume: isLive && distanceM !== null && distanceM <= RESUME_RADIUS_M, distanceM };
}
