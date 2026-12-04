// Shared 3-2-1-GO countdown timer used by both the Record screen and the race start gate
// It only owns the ticking: callers decide when to start it and what to do at GO.
import { useCallback, useEffect, useRef, useState } from 'react';

/** First number shown by the countdown. */
export const COUNTDOWN_FROM = 3;
/** Time (ms) each of the numbers 3, 2, 1 stays on screen. */
export const TICK_MS = 1000;
/** Time (ms) the GO step stays on screen before the countdown closes. */
export const GO_MS = 1000;

/** 3, 2, 1 while counting, 0 while GO is shown, null when idle. */
export type CountdownValue = 3 | 2 | 1 | 0 | null;

interface Options {
  /** Called exactly once, at the moment the count goes from 1 to GO. */
  onGo: () => void;
}

/**
 * Runs the countdown. `start()` begins at COUNTDOWN_FROM (and does nothing if one is already running),
 * `cancel()` stops it, but only while a number (3, 2 or 1) is showing, so GO can't be cancelled. The
 * count steps down one number per TICK_MS; at the 1 -> 0 step the latest `onGo` is called once (held in a
 * ref so a re-rendered callback is never stale), and after GO_MS the count returns to null. One timeout
 * per step is cleared on every re-run and on unmount, so strict-mode double effects and cancellation
 * never leave a stray timer or double fire.
 */
export function useCountdown({ onGo }: Options): {
  count: CountdownValue;
  start: () => void;
  cancel: () => void;
} {
  const [count, setCount] = useState<CountdownValue>(null);
  const onGoRef = useRef(onGo);

  useEffect(() => {
    onGoRef.current = onGo;
  }, [onGo]);

  // Tick: one timeout per displayed step. 3 and 2 step down, 1 fires onGo and shows GO, GO closes.
  useEffect(() => {
    if (count === null) return;
    const id = setTimeout(
      () => {
        if (count === 3) setCount(2);
        else if (count === 2) setCount(1);
        else if (count === 1) {
          setCount(0);
          onGoRef.current();
        } else setCount(null);
      },
      count === 0 ? GO_MS : TICK_MS
    );
    return () => clearTimeout(id);
  }, [count]);

  /** Starts the countdown at 3; ignored if one is already running (including GO). */
  const start = useCallback(() => {
    setCount((prev) => (prev === null ? COUNTDOWN_FROM : prev));
  }, []);

  /** Stops the countdown while 3, 2 or 1 is showing; does nothing at GO or when idle. */
  const cancel = useCallback(() => {
    setCount((prev) => (prev !== null && prev > 0 ? null : prev));
  }, []);

  return { count, start, cancel };
}
