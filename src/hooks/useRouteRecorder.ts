// Route recording state machine (idle/recording/paused) built on GpsTracker.
// Filters low-quality GPS fixes, produces a RouteDraft and saves it as a SavedRoute.
// Also exposes when the last usable fix arrived and how accurate it was (lastFixAt / lastAccuracyM),
// which the GPS signal indicator reads.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { totalDistance } from '../services/distance';
import { elevationGain } from '../services/elevation';
import { AcceptedFix, checkFix } from '../services/fixFilter';
import { GpsTracker } from '../services/gpsTracker';
import { saveLastLocation, saveRoute } from '../services/storage';
import { makeUuid } from '../services/uuid';
import { ActivityType, RoutePoint, RouteVisibility, SavedRoute } from '../types/route';

export type RecorderStatus = 'idle' | 'recording' | 'paused';


export interface RouteDraft {
  points: RoutePoint[];
  durationMs: number;
  distanceMeters: number;
  elevationGainMeters: number;
  activity: ActivityType;
}

/**
 * Records GPS points while status is "recording", tracking active time (excluding pauses),
 * distance and elevation gain. Each incoming fix is vetted by checkFix (stale, inaccurate,
 * jitter and implausible-speed fixes are dropped) before it becomes a point.
 * finish() stops GPS and returns the draft.
 * `lastFixAt` (Date.now() ms) and `lastAccuracyM` describe the last *usable* fix: one that was accepted, or rejected
 * only as jitter (the user standing still still has a good signal). Inaccurate, stale and implausible fixes
 * don't count, so a run of them reads as a weak/lost signal. Both are null until the first usable fix.
 */
export function useRouteRecorder() {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [activity, setActivity] = useState<ActivityType>('run');
  const [points, setPoints] = useState<RoutePoint[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastFix, setLastFix] = useState<{ at: number; accuracyM: number | null } | null>(null);

  const trackerRef = useRef(new GpsTracker());
  const statusRef = useRef<RecorderStatus>('idle');
  const accumulatedRef = useRef(0); 
  const segmentStartRef = useRef(0);
  const startedAtRef = useRef(0);
  const lastAcceptedRef = useRef<AcceptedFix | undefined>(undefined); 
  const activityRef = useRef<ActivityType>('run'); 

  // Stop tracking if the screen closes mid-run, or background updates would keep going
  useEffect(() => {
    const tracker = trackerRef.current;
    return () => tracker.stop();
  }, []);

  const changeStatus = (s: RecorderStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  /** Active recording time in ms: accumulated time from earlier segments plus the current one (pauses excluded). */
  const activeMs = () =>
    accumulatedRef.current +
    (statusRef.current === 'recording' ? Date.now() - segmentStartRef.current : 0);

  // Keep the ref in sync so the once-created fix callback sees the current activity.
  useEffect(() => {
    activityRef.current = activity;
  }, [activity]);

  useEffect(() => {
    if (status !== 'recording') return;
    const id = setInterval(() => setElapsedMs(activeMs()), 500);
    return () => clearInterval(id);
  }, [status]);

  /** Clears all per-run state (points, elapsed time, accumulated time, last accepted and last usable fix). Only touches setters and refs, so it is stable. */
  const resetRun = useCallback(() => {
    setPoints([]);
    setElapsedMs(0);
    setLastFix(null);
    accumulatedRef.current = 0;
    lastAcceptedRef.current = undefined;
  }, []);

  /** Starts the GPS watch. Accepted fixes are appended as points. */
  const start = useCallback(async () => {
    resetRun();
    segmentStartRef.current = Date.now();
    startedAtRef.current = Date.now();
    changeStatus('recording');

    await trackerRef.current.start(
      (fix) => {
        if (statusRef.current !== 'recording') return;
        const rejection = checkFix(
          fix,
          lastAcceptedRef.current,
          startedAtRef.current,
          activityRef.current
        );
        // Jitter means the signal is fine and the user is just not moving, so it still counts as signal.
        if (rejection === null || rejection === 'jitter') {
          setLastFix({ at: Date.now(), accuracyM: fix.accuracy });
        }
        if (rejection) {
          // Remove later only for debugging. The user doesn't need to see this in production.
          if (__DEV__) console.debug('Fix rejected:', rejection, 'accuracy:', fix.accuracy);
          return;
        }
        lastAcceptedRef.current = { lat: fix.lat, lng: fix.lng, timestamp: fix.timestamp };
        setPoints((prev) => [
          ...prev,
          { lat: fix.lat, lng: fix.lng, t: activeMs(), alt: fix.altitude ?? undefined },
        ]);
      },
      (message) => {
        console.warn('Recorder GPS error:', message);
        changeStatus('idle'); 
      },
      { background: true },
    );
  }, [resetRun]);

  /** Freezes the active-time total and stops appending points until resume(). */
  const pause = useCallback(() => {
    accumulatedRef.current = activeMs();
    changeStatus('paused');
    setElapsedMs(accumulatedRef.current);
  }, []);

  /** Starts a new timing segment and resumes appending points. */
  const resume = useCallback(() => {
    segmentStartRef.current = Date.now();
    changeStatus('recording');
  }, []);

  const distanceMeters = useMemo(
    () => totalDistance(points.map((p) => ({ lat: p.lat, lng: p.lng }))),
    [points]
  );

  
  const elevationGainMeters = useMemo(() => elevationGain(points), [points]);

  /**
   * Stops the GPS watch and returns the recorded points and stats as a RouteDraft.
   * Also clears the recorder. The returned draft keeps its own reference to the old points array.
   */
  const finish = useCallback((): RouteDraft => {
    const durationMs = activeMs();
    trackerRef.current.stop();
    changeStatus('idle');
    const draft: RouteDraft = { points, durationMs, distanceMeters, elevationGainMeters, activity };
    resetRun();
    return draft;
  }, [points, distanceMeters, elevationGainMeters, activity, resetRun]);

  return {
    status,
    activity,
    setActivity,
    points,
    elapsedMs,
    lastFixAt: lastFix?.at ?? null,
    lastAccuracyM: lastFix?.accuracyM ?? null,
    distanceMeters,
    elevationGainMeters,
    start,
    pause,
    resume,
    finish,
  };
}

/**
 * Persists a draft as a SavedRoute and remembers its end point as the last known location.
 * With the signed-in account's `ownerId`, the route always records who it belongs to, so other accounts
 * on the same phone don't see or delete it. With `upload` too, it is also marked to be uploaded;
 * call uploadPendingRoutes() afterwards. `visibility` ('public' or 'private') says who can see an
 * uploaded route; it defaults to 'private' (the creator and their friends).
 */
export async function saveDraft(
  draft: RouteDraft,
  name: string,
  opts: { upload?: boolean; ownerId?: number; visibility?: RouteVisibility } = {}
): Promise<SavedRoute> {
  // Uploading needs an account, and the server needs at least two points to make a route;
  // otherwise the route just stays on the phone
  if (draft.points.length < 2) throw new Error('A route needs at least 2 GPS points.');
  const upload = Boolean(opts.upload) && opts.ownerId != null && draft.points.length >= 2;
  const route: SavedRoute = {
    id: `${Date.now()}`,
    name,
    createdAt: Date.now(),
    points: draft.points,
    distanceMeters: draft.distanceMeters,
    durationMs: draft.durationMs,
    elevationGainMeters: draft.elevationGainMeters,
    activity: draft.activity,
    // Whose route it is, upload or not
    ...(opts.ownerId != null ? { ownerId: opts.ownerId } : {}),
    ...(upload
      ? {
          clientId: makeUuid(),
          visibility: opts.visibility ?? ('private' as const),
          upload: { state: 'pending' as const },
        }
      : {}),
  };
  await saveRoute(route);
  const end = draft.points[draft.points.length - 1];
  if (end) await saveLastLocation({ lat: end.lat, lng: end.lng });
  
  return route;
}