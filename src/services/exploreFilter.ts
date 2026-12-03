// Decides which routes the Explore screen lists, from the search text and the filter chips. Pure, so it can be unit tested.
import type { Info } from '../hooks/useSharedRoutes';
import type { LatLng } from '../types/map';
import type { ActivityType, SavedRoute } from '../types/route';
import { haversineDistance } from './distance';
import { serverIdOf } from './myRoutes';
import { activityOf, isOwnedBy } from './routeInfo';

/** Audience filter group: routes from friends, other people's public routes, or my own routes. */
export type Audience = 'friends' | 'public' | 'mine';

export interface ExploreFilter {
  /** Search text, matched against the route's name and its creator's username. */
  query: string;
  /** null shows both runs and rides. */
  activity: ActivityType | null;
  /** null shows everyone's. */
  audience: Audience | null;
  /** The signed-in user, to tell my routes from other people's. */
  myId: number | undefined;
  /** A live location sorts the result closest first. Pass null to keep the given order. */
  position: LatLng | null;
}

/** The routes that match every part of the filter. `info` holds who made each shared route, keyed by server id. */
export function filterExploreRoutes(routes: SavedRoute[], info: Record<string, Info>, filter: ExploreFilter): SavedRoute[] {
  const { activity, audience, myId, position } = filter;
  const q = filter.query.trim().toLowerCase();
  const list = routes.filter((r) => {
    const i = info[serverIdOf(r.id)];
    return (
      (r.name.toLowerCase().includes(q) || (i?.creator ?? '').toLowerCase().includes(q)) &&
      (activity === null || activityOf(r) === activity) &&
      (audience !== 'friends' || !!i?.byFriend) &&
      (audience !== 'public' || (r.visibility === 'public' && !isOwnedBy(r, myId))) &&
      (audience !== 'mine' || isOwnedBy(r, myId))
    );
  });
  if (position) {
    const distanceTo = (r: SavedRoute) => (r.points[0] ? haversineDistance(position, r.points[0]) : Infinity);
    list.sort((a, b) => distanceTo(a) - distanceTo(b));
  }
  return list;
}
