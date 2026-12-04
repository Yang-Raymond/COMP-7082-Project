// Hook that checks, after a short pause in typing, whether a username is free. Shared by the sign-up form and the
// Google username step so the debounce logic lives in one place.
import { useEffect, useState } from 'react';
import { checkUsernameAvailable } from './auth';

export type NameState = 'idle' | 'checking' | 'available' | 'taken';

const DEBOUNCE_MS = 400;

/** Returns 'idle' | 'checking' | 'available' | 'taken' for `username`. Waits 400 ms after the last keystroke, skips names
 *  shorter than 3 characters, and ignores stale replies. Stays 'idle' when `enabled` is false or the server call fails.
 *  The state is derived from the last finished check, so nothing is set synchronously inside the effect. */
export function useUsernameAvailability(username: string, enabled: boolean): NameState {
  const [result, setResult] = useState<{ name: string; state: NameState } | null>(null);
  const name = username.trim();
  const active = enabled && name.length >= 3;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      let state: NameState = 'idle';
      try {
        state = (await checkUsernameAvailable(name)) ? 'available' : 'taken';
      } catch {
      }
      if (!cancelled) setResult({ name, state });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [name, active]);

  if (!active) return 'idle';
  return result?.name === name ? result.state : 'checking';
}
