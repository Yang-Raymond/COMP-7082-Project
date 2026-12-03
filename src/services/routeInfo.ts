// Questions the app asks about a saved route, answered in one place so screens don't read its upload fields
// themselves. Pure, so it can be unit tested.
import type { ActivityType, SavedRoute } from '../types/route';

/** The server's id for the route, or null when it isn't on the server (phone-only, still uploading, or refused). */
export function uploadedServerId(route: SavedRoute): string | null {
  return route.upload?.state === 'done' ? route.upload.serverId : null;
}

/** True once the route is on the server, so it has a leaderboard and other people can see it. */
export const isUploaded = (route: SavedRoute) => uploadedServerId(route) !== null;

/** True for a route saved with "Save only": it was never marked for upload, so it lives on this phone alone. */
export const isPhoneOnly = (route: SavedRoute) => !route.upload;

/** True when the route belongs to this account. A route with no owner belongs to nobody, including a signed-out user. */
export const isOwnedBy = (route: SavedRoute, userId: number | undefined) => userId != null && route.ownerId === userId;

/** Run or bike. Routes saved before activities existed have none and count as runs. */
export const activityOf = (route: SavedRoute): ActivityType => route.activity ?? 'run';
