// Ghost race state: derives the user's ahead/behind delta against the route's fastest run
// from the shared route recorder's clock (ghost positions come from useGhosts). Opens no GPS watch or timer of its own.
import { useMemo } from 'react';
import { computeGhostDelta } from '../services/ghostCompare';
import { GhostDelta, RoutePoint, SavedRoute } from '../types/route';

/**
 * Computes the live delta against the route's own (fastest) run. `userPoints[].t` must be
 * the recorder's active clock (pauses excluded), the same clock the saved route's points use.
 * `delta` compares the user's latest accepted point to the ghost and is null until the user has a point.
 */
export function useGhostRace(
  route: SavedRoute,
  userPoints: RoutePoint[]
): { delta: GhostDelta | null } {
  const lastUser = userPoints[userPoints.length - 1];
  const delta = useMemo(
    () => (lastUser ? computeGhostDelta(route, lastUser.lat, lastUser.lng, lastUser.t) : null),
    [route, lastUser],
  );

  return { delta };
}
