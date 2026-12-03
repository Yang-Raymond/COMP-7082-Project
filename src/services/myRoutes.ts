// The signed-in person's own routes, put together from this phone and the server. Pure, so it can be unit tested.
import type { SavedRoute } from '../types/route';
import { isOwnedBy, uploadedServerId } from './routeInfo';

const SERVER_PREFIX = 'server-';

/** The app's id for a route that came from the server, so it can't clash with an id made on this phone. */
export const appIdFor = (serverId: string) => `${SERVER_PREFIX}${serverId}`;

/** The server's id for a route, given the app's id for it. An id without the prefix comes back unchanged. */
export const serverIdOf = (appId: string) => (appId.startsWith(SERVER_PREFIX) ? appId.slice(SERVER_PREFIX.length) : appId);

/**
 * My routes: the ones saved on this phone, then any published ones this phone doesn't have (recorded on another phone).
 * Phone storage is shared by every account that signs in here, so only `userId`'s routes are taken from it.
 * When a route is in both lists the phone's copy wins, so pins and upload state keep working.
 * The server's copies are marked as mine, so screens can treat both kinds the same.
 */
export function mergeMyRoutes(onThisPhone: SavedRoute[], published: SavedRoute[], userId: number | undefined): SavedRoute[] {
  const local = onThisPhone.filter((r) => isOwnedBy(r, userId));
  const uploadedFromHere = new Set(local.map(uploadedServerId).filter((id) => id !== null));
  const elsewhere = published.filter((r) => !uploadedFromHere.has(serverIdOf(r.id))).map((r) => ({ ...r, ownerId: userId }));
  return [...local, ...elsewhere];
}
