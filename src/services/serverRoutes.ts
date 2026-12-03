// Loads routes from the server (a single route by id, or the shared ones) and archives users own uploaded routes,
// converting the server's shape into SavedRoute, including the ghost owner's name for race banners.
// Also loads the set of ghosts to race against on a route (see fetchGhosts).
import { authedApi } from '../auth/auth';
import type { ActivityType, Ghost, RoutePoint, RouteVisibility, SavedRoute } from '../types/route';

/** Archives one of your uploaded routes on the server. The server only allows the route's creator to do this. */
export const archiveRoute = (serverId: string) => authedApi(`/routes/${serverId}/delete`, {});

/** Switches one of your uploaded routes between public and private. The server only allows the route's creator to do this. */
export const setRouteVisibility = (serverId: string, visibility: RouteVisibility) =>
  authedApi(`/routes/${serverId}/visibility`, { visibility });

/** A route as GET /routes/:id sends it (see RouteOut in server/src/routes.ts). */
interface ServerRoute {
  id: string;
  name: string;
  createdAt: number;
  points: RoutePoint[];
  distanceMeters: number;
  durationMs: number;
  elevationGainMeters?: number;
  activity: ActivityType;
  visibility: RouteVisibility;
  ghostName?: string;
}

const SERVER_PREFIX = 'server-';

/** The app's id for a route that came from the server, so it can't clash with an id made on this phone. */
export const appIdFor = (serverId: string) => `${SERVER_PREFIX}${serverId}`;

/** The server's id for a route, given the app's id for it. An id without the prefix comes back unchanged. */
export const serverIdOf = (appId: string) => (appId.startsWith(SERVER_PREFIX) ? appId.slice(SERVER_PREFIX.length) : appId);

/** Converts a route as the server sends it into the app's SavedRoute. */
const toSavedRoute = (r: ServerRoute): SavedRoute => ({
  id: appIdFor(r.id),
  name: r.name,
  createdAt: r.createdAt,
  points: r.points,
  distanceMeters: r.distanceMeters,
  durationMs: r.durationMs,
  elevationGainMeters: r.elevationGainMeters ?? 0,
  activity: r.activity,
  visibility: r.visibility,
  upload: { state: 'done', serverId: r.id },
  ...(r.ghostName ? { ghostName: r.ghostName } : {}),
});

/**
 * Loads a route you're allowed to see (yours, public, or a friend's) from the server, in the shape the Race
 * screen expects. Its path and time to beat are the fastest run so far. Nothing is stored on the phone.
 */
export async function fetchRoute(serverId: string): Promise<SavedRoute> {
  return toSavedRoute(await authedApi<ServerRoute>(`/routes/${serverId}`));
}

/**
 * Routes made by other people that I'm allowed to see: public ones, and my accepted friends' private ones.
 * Same shape as fetchRoute, so the Race screen treats them the same way. Never includes my own routes.
 */
export async function fetchSharedRoutes(): Promise<SavedRoute[]> {
  const { routes } = await authedApi<{ routes: ServerRoute[] }>('/routes/shared');
  return routes.map(toSavedRoute);
}

/** Every route I have published, newest first, whichever phone it was recorded on. */
export async function fetchMyRoutes(): Promise<SavedRoute[]> {
  const { routes } = await authedApi<{ routes: ServerRoute[] }>('/routes/mine');
  return routes.map(toSavedRoute);
}

/**
 * Loads the ghosts to race a route against from GET /routes/:id/ghosts, fastest first: everyone in the challenge
 * for a challenge race, otherwise the route's top runners. The signed-in user's own run is named "You".
 */
export async function fetchGhosts(serverId: string): Promise<Ghost[]> {
  const { ghosts } = await authedApi<{
    ghosts: { userId: number; username: string; durationMs: number; isMe: boolean; points: RoutePoint[] }[];
  }>(`/routes/${serverId}/ghosts`);
  return ghosts.map((g) => ({
    id: String(g.userId),
    name: g.isMe ? 'You' : g.username,
    durationMs: g.durationMs,
    points: g.points,
  }));
}
