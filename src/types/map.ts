// Shared props for the GhostMap component. Implemented by the native (Mapbox)
// GhostMap.tsx.
import type { Ref } from 'react';

export interface LatLng {
  lat: number;
  lng: number;
}

/** A ghost to draw on the map: its runner's avatar at the ghost's current position. */
export interface MapGhost {
  id: string;
  /** Runner's name, used for the avatar letter and colour. */
  name: string;
  position: LatLng;
  /** True for the fastest ghost, which is drawn with a highlight ring. */
  highlight: boolean;
}

/** A tappable pin drawn at the specified coordinate */
export interface MapPin {
  id: string;
  coordinate: LatLng;
  /** Route creator's username, shown as the pin's avatar letter. */
  name?: string;
  /** Creator's photo, when the app has one. */
  photo?: string | null;
}

/** Provides methods to control the map programmatically */
export interface GhostMapHandle {
  /** Move the camera onto `center` and keep following it until the user pans. */
  recenter: () => void;
  /** Animate the camera to show the whole `points` path (also stops following). */
  fitTo: (points: LatLng[]) => void;
}

/** Props for the GhostMap component. */
export interface GhostMapProps {
  /** Ref to the map handle. */
  ref?: Ref<GhostMapHandle>;
  /** Camera center and user-dot position; the camera follows it while the follow lock is on. null/undefined while no location is known yet. */
  center?: LatLng | null;
  /** Route polyline to draw. */
  path?: LatLng[];
  /** Route being raced; drawn beneath `path`. */
  ghostPath?: LatLng[];
  /** Ghosts at their current positions during a race, each drawn as its runner's avatar. */
  ghosts?: MapGhost[];
  /** Open the camera fitted to these points instead of on `center`. */
  initialBounds?: LatLng[];
  /** Draw the user's location dot. */
  showUser?: boolean;
  /** Draw a hollow ring at the start of `path` and a filled dot at its end. Needs at least 2 path points. */
  showEndpoints?: boolean;
  /** Zoom the camera to fit the whole path instead of following the user. */
  fitPath?: boolean;
  /** Path color. */
  pathColor?: string;
  /** Allow pan/zoom gestures. */
  interactive?: boolean;
  /** Pins to draw */
  pins?: MapPin[];
  /** A searched place, drawn as a map pin whose tip sits on the coordinate. */
  placePin?: LatLng | null;
  /** Called with the pin's id when a pin is tapped. */
  onPinPress?: (id: string) => void;
  /** Called with the follow-lock state whenever it changes (and once on mount). */
  onFollowChange?: (following: boolean) => void;
}
