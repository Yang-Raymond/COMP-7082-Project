// Route types shared by recording, storage, the server sync and racing: the activity and visibility kinds,
// a recorded point, a saved route (with its upload state and ghost owner), a ghost (one runner's replayed run), and the live ghost delta.
export type ActivityType = 'run' | 'bike';

export type RouteVisibility = 'public' | 'private';
export interface RoutePoint {
  lat: number;
  lng: number;
  /** Active time in ms since the start (pauses excluded). */
  t: number;
  /** Altitude in metres, when the GPS reported one. */
  alt?: number;
}

export interface SavedRoute {
  id: string;
  name: string;
  createdAt: number;
  points: RoutePoint[];
  distanceMeters: number;
  durationMs: number;
  elevationGainMeters?: number;
  activity?: ActivityType;
  visibility?: RouteVisibility;
  /** Only on "Save & Challenge" routes: a UUID made on the phone, so the server can spot a retried upload. */
  clientId?: string;
  /** Only on "Save & Challenge" routes: the account that saved it. It's only uploaded while that account is signed in. */
  ownerId?: number;
  /** Only on "Save & Challenge" routes. Routes without it stay on this phone. */
  upload?: RouteUpload;
  ghostName?: string;
}

/** Where a "Save & Challenge" route is in being uploaded to the server. */
export type RouteUpload =
  | { state: 'pending' } // saved here, not on the server yet; retried after the next save, sign-in or return to the app
  | { state: 'done'; serverId: string } // the server's id for it, for GET /routes/:id
  | { state: 'failed'; error: string }; // the server refused it and always will (e.g. too few points)

export interface GhostDelta {
  /** User time minus ghost time (ms) at the ghost point nearest the user. Negative = ahead. */
  deltaMs: number;
  /** Index of that nearest route point as a 0..1 fraction of the route (the user's progress, not the ghost's). */
  progress: number;
  ghostPosition: { lat: number; lng: number };
}

/** One runner's run, replayed as a ghost during a race. */
export interface Ghost {
  /** Stable key: the runner's user id on the server, or "route" for the single fallback ghost. */
  id: string;
  /** Name shown on the avatar: "You" for the signed-in user's own run, otherwise the runner's username. */
  name: string;
  durationMs: number;
  /** The run's timed points, on the same active-time clock as the recorder. */
  points: RoutePoint[];
}
