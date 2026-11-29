// Ghosts for a race: loads the runs to race against (all challenge people, or the route's top runners) from the
// server once, and works out where each ghost is and how far along the route it has got at the recorder's clock.
// Local routes, and server routes while loading or after an error, use the single ghost the route already carries.
import { useEffect, useMemo, useState } from 'react';
import { useAuthContext } from '../auth';
import { cumulativeDistances, ghostPositionAt, ghostProgressAt } from '../services/ghostCompare';
import { fetchGhosts } from '../services/serverRoutes';
import type { Ghost, SavedRoute } from '../types/route';
import type { LatLng } from '../types/map';

/** A ghost at one moment of the race. */
export interface GhostState {
  id: string;
  name: string;
  /** Where the ghost is, or null when its run has no points. */
  position: LatLng | null;
  /** How far along the route the ghost is, 0..1. */
  progress: number;
  /** True for the fastest ghost. */
  highlight: boolean;
}

/**
 * Returns every ghost's position and progress `elapsedMs` into the race (the recorder's active clock).
 * For a route on the server (`serverId` set) the ghost list is fetched once per `serverId`, guarded against
 * a stale response after unmount. Until it arrives, or if it fails or comes back empty, the route's own
 * fastest run is the only ghost, named "You" when it is the signed-in user's own run (always the case for a local route, which is the user's own recording). The list and each
 * ghost's cumulative distances are memoized, so a tick only does one binary search per ghost. The fastest
 * ghost (lowest durationMs) is flagged `highlight`.
 */
export function useGhosts(route: SavedRoute, serverId: string | null, elapsedMs: number): GhostState[] {
  const { user } = useAuthContext();
  const username = user?.username;
  const [loaded, setLoaded] = useState<{ serverId: string; ghosts: Ghost[] } | null>(null);

  useEffect(() => {
    if (!serverId) return;
    let cancelled = false;
    fetchGhosts(serverId)
      .then((ghosts) => {
        if (!cancelled) setLoaded({ serverId, ghosts });
      })
      .catch((e) => {
        console.warn('[ghosts] could not load ghosts, using the route\'s own ghost', e); // keep the single-ghost fallback
      });
    return () => {
      cancelled = true;
    };
  }, [serverId]);

  // The fallback ghost when server ghosts are not available. 
  const fallback = useMemo<Ghost>(
    () => ({
      id: 'route',
      name: !serverId || (route.ghostName && route.ghostName === username) ? 'You' : (route.ghostName ?? 'Ghost'),
      durationMs: route.durationMs,
      points: route.points,
    }),
    [serverId, route.ghostName, route.durationMs, route.points, username],
  );

  // Each ghost with its cumulative distances and whether it is the fastest. 
  const prepared = useMemo(() => {
    const list = loaded && loaded.serverId === serverId && loaded.ghosts.length > 0 ? loaded.ghosts : [fallback];
    const fastest = Math.min(...list.map((g) => g.durationMs));
    const fastestIndex = list.findIndex((g) => g.durationMs === fastest);
    return list.map((g, i) => ({ ghost: g, cumulative: cumulativeDistances(g.points), highlight: i === fastestIndex }));
  }, [loaded, serverId, fallback]);

  return useMemo(
    () =>
      prepared.map(({ ghost, cumulative, highlight }) => ({
        id: ghost.id,
        name: ghost.name,
        position: ghostPositionAt(ghost.points, elapsedMs),
        progress: ghostProgressAt(ghost.points, cumulative, elapsedMs),
        highlight,
      })),
    [prepared, elapsedMs],
  );
}
