// Connects the app to push notifications while someone is signed in: registers this phone with the server,
// opens the right place when a notification is tapped, and refreshes data when one arrives while the app is open.
import { useEffect, useRef } from 'react';
import { registerForPush, subscribeToNotifications, type PushPayload } from '../services/notifications';

interface Options {
  /** Signed-in user id, or undefined when logged out (then nothing is registered or listened to). */
  userId?: number;
  /** A notification was tapped. `payload.type` says what it was about. */
  onOpen: (payload: PushPayload) => void;
  /** A notification arrived while the app was open. */
  onReceive: () => void;
}

/**
 * Registers for push when `userId` is set (and listens for taps/arrivals until it changes or the screen unmounts).
 * The callbacks are kept in a ref, so passing new functions each render doesn't re-subscribe.
 */
export function usePushNotifications({ userId, onOpen, onReceive }: Options) {
  const handlers = useRef({ onOpen, onReceive });
  useEffect(() => {
    handlers.current = { onOpen, onReceive };
  });

  useEffect(() => {
    if (userId == null) return;
    registerForPush();
    return subscribeToNotifications({
      onOpen: (p) => handlers.current.onOpen(p),
      onReceive: () => handlers.current.onReceive(),
    });
  }, [userId]);
}
