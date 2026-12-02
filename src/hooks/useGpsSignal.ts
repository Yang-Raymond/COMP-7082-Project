// GPS signal monitor for runs and races: turns the last usable fix's age and accuracy into a
// strong / weak / lost level for the GPS pill, vibrates once each time the signal becomes lost, and runs a
// termination countdown once the signal is lost.
// Opens no GPS watch of its own. The caller passes in data from the recorder or the location provider.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** Accuracy (m) at or below which the signal is strong. */
export const STRONG_MAX_ACCURACY_M = 10;
/** Accuracy (m) above which the signal is weak (the recorder rejects fixes worse than ~20 m anyway). */
export const WEAK_MAX_ACCURACY_M = 20;
/** Time (ms) without a usable fix after which the signal is weak. */
export const WEAK_AFTER_MS = 3_000;
/** Time (ms) without a usable fix after which the signal is lost. */
export const LOST_AFTER_MS = 10_000;
/** Once lost, how long (ms) the signal may stay lost before the run is terminated. */
export const TERMINATE_GRACE_MS = 10_000;
const TICK_MS = 1000;

export type GpsLevel = 'strong' | 'weak' | 'lost';

interface Options {
  /** Date.now() (ms) of the last usable fix, or null if none yet. */
  lastFixAt: number | null;
  /** Accuracy (m) of that fix, or null if unknown. */
  accuracyM: number | null;
  /** The termination countdown runs only while true. */
  active: boolean;
  /** Called at most once per activation when the signal has stayed lost for TERMINATE_GRACE_MS. */
  onLost: () => void;
}

/**
 * Returns the GPS `level` and `lostSecondsLeft` (seconds until termination, meaningful while `lost` and `active`).
 * A 1 s interval (plus an immediate re-check whenever the inputs change) refreshes the level. It is derived from
 * the time since the later of the last usable fix, the moment `active` last turned true and the hook's mount, so a
 * fresh run (or a resume after a pause) starts with a full grace period instead of inheriting an old fix time:
 * >= LOST_AFTER_MS is lost, >= WEAK_AFTER_MS, an
 * accuracy above STRONG_MAX_ACCURACY_M, an unknown accuracy or no fix yet is weak, anything else is strong.
 * Each time the level changes to lost while `active` it vibrates once (warning), which is when the red banner
 * appears. Nothing vibrates while paused, before the start or at mount, and a "lost" level left over from a pause is
 * ignored on resume (no vibration, no countdown) until the level has been re-checked against the fresh grace period.
 * While active and lost, another interval counts down TERMINATE_GRACE_MS and calls
 * `onLost` once when it reaches zero (without a further vibration). A usable fix, pausing or deactivating clears it and resets the
 * countdown. Returning from the background (AppState 'active') restarts both the grace window and the countdown. All timers are cleaned up on every re-run and on unmount (strict-mode safe), and the
 * latest `onLost` is read through a ref so a stale closure is never called.
 */
export function useGpsSignal({ lastFixAt, accuracyM, active, onLost }: Options): {
  level: GpsLevel;
  lostSecondsLeft: number;
} {
  const graceSeconds = Math.ceil(TERMINATE_GRACE_MS / 1000);
  const [mountedAt] = useState(() => Date.now());
  const [level, setLevel] = useState<GpsLevel>('weak');
  const [lostSecondsLeft, setLostSecondsLeft] = useState(graceSeconds);
  const onLostRef = useRef(onLost);
  const firedRef = useRef(false);
  const armedAtRef = useRef(mountedAt);
  const countdownStartRef = useRef(0);
  const levelAtRef = useRef(0);

  useEffect(() => {
    onLostRef.current = onLost;
  }, [onLost]);

  // Each time the run becomes active, restart the grace reference and allow one more termination.
  useEffect(() => {
    if (active) armedAtRef.current = Date.now();
    firedRef.current = false;
  }, [active]);

  // Returning to the foreground restarts the grace window and the countdown,
  // so timers that were frozen meanwhile can never end a run instantly on stale timestamps. Background fixes still
  // reach the recorder, so this is only a guard.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      const t = Date.now();
      armedAtRef.current = t;
      countdownStartRef.current = t;
    });
    return () => sub.remove();
  }, []);

  // Level: recomputed right after any change and then every second, from the time since the later of the
  // last usable fix and the grace reference. Timer callbacks do the setState, never the effect body.
  useEffect(() => {
    const compute = () => {
      levelAtRef.current = Date.now();
      // The grace reference only protects a run in progress. Before a run, no fix (or an old one) is simply lost.
      const since = active ? Math.max(lastFixAt ?? 0, armedAtRef.current) : (lastFixAt ?? 0);
      const sinceMs = Math.max(0, Date.now() - since);
      if (sinceMs >= LOST_AFTER_MS) setLevel('lost');
      else if (lastFixAt === null || sinceMs >= WEAK_AFTER_MS || accuracyM === null || accuracyM > STRONG_MAX_ACCURACY_M) {
        setLevel('weak');
      } else {
        setLevel('strong');
      }
    };
    const first = setTimeout(compute, 0);
    const id = setInterval(compute, TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [lastFixAt, accuracyM, active]);
  const lost = level === 'lost';

  // One warning vibration each time the signal becomes lost while the check is active.
  useEffect(() => {
    if (active && lost && levelAtRef.current >= armedAtRef.current) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }, [active, lost]);

  // Termination countdown, running only while active and lost.
  useEffect(() => {
    if (!active || !lost || levelAtRef.current < armedAtRef.current) return;
    countdownStartRef.current = Date.now();
    const id = setInterval(() => {
      const left = TERMINATE_GRACE_MS - (Date.now() - countdownStartRef.current);
      if (left > 0) {
        setLostSecondsLeft(Math.ceil(left / 1000));
      } else if (!firedRef.current) {
        firedRef.current = true;
        clearInterval(id);
        setLostSecondsLeft(0);
        onLostRef.current();
      }
    }, TICK_MS);
    return () => {
      clearInterval(id);
      // Reset for the next episode (cleanup runs from an effect teardown, not during render).
      setLostSecondsLeft(graceSeconds);
    };
  }, [active, lost, graceSeconds]);

  return { level, lostSecondsLeft };
}
