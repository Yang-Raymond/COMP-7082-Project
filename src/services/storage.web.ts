// Web local persistence (localStorage); same API as storage.ts.
import { SavedRoute } from '../types/route';
import type { LatLng } from '../types/map';
import { parseLatLng } from './location';

const KEY = 'ghost-racer:routes';
const LAST_LOCATION_KEY = 'ghost-racer:last-location';

export async function getRoutes(): Promise<SavedRoute[]> {
  const raw = window.localStorage.getItem(KEY);
  return raw ? JSON.parse(raw) : [];
}

export async function saveRoute(route: SavedRoute): Promise<void> {
  const routes = await getRoutes();
  routes.push(route);
  window.localStorage.setItem(KEY, JSON.stringify(routes));
}

export async function deleteRoute(id: string): Promise<void> {
  const routes = await getRoutes();
  window.localStorage.setItem(KEY, JSON.stringify(routes.filter((r) => r.id !== id)));
}

/** Removes locally saved routes associated with a deleted account and returns their ids. */
export async function deleteRoutesForUser(userId: number): Promise<string[]> {
  const routes = await getRoutes();
  const removedIds = routes.filter((r) => r.ownerId === userId).map((r) => r.id);
  window.localStorage.setItem(KEY, JSON.stringify(routes.filter((r) => r.ownerId !== userId)));
  return removedIds;
}

/** Changes some fields of one saved route, such as its upload state. Does nothing if it was deleted. */
export async function updateRoute(id: string, patch: Partial<SavedRoute>): Promise<void> {
  const routes = await getRoutes();
  window.localStorage.setItem(KEY, JSON.stringify(routes.map((r) => (r.id === id ? { ...r, ...patch } : r))));
}

/** Returns the last location the app saw, or null if none is stored or the stored value is invalid. */
export async function getLastLocation(): Promise<LatLng | null> {
  try {
    return parseLatLng(window.localStorage.getItem(LAST_LOCATION_KEY));
  } catch {
    return null; // storage blocked (e.g. private mode)
  }
}

/** Persists the user's latest location so the map can open there on the next load. */
export async function saveLastLocation(pos: LatLng): Promise<void> {
  try {
    window.localStorage.setItem(LAST_LOCATION_KEY, JSON.stringify({ lat: pos.lat, lng: pos.lng }));
  } catch {
    // Best effort: losing the cached location only affects the next startup view.
  }
}

export async function clearLastLocation(): Promise<void> {
  try {
    window.localStorage.removeItem(LAST_LOCATION_KEY);
  } catch {
    // Best effort: blocked storage only leaves the cached map location on this device.
  }
}
const ONBOARDED_KEY = 'ghost-racer:onboarded';

export async function hasOnboarded(): Promise<boolean> {
  return window.localStorage.getItem(ONBOARDED_KEY) === '1';
}

export async function markOnboarded(): Promise<void> {
  window.localStorage.setItem(ONBOARDED_KEY, '1');
}

/** Any JSON value saved under `key`, or null if nothing has been saved yet. */
export async function readJSON<T>(key: string): Promise<T | null> {
  const raw = window.localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function writeJSON(key: string, value: unknown): Promise<void> {
  window.localStorage.setItem(key, JSON.stringify(value));
}
