// Ghost race maths: where the ghost is at a given time, how far along the route it is, and how far ahead/behind the user is.
// Pure functions over a saved route's timed points (`RoutePoint.t` is active ms since start, pauses excluded).
import { SavedRoute, GhostDelta, RoutePoint } from '../types/route';
import type { LatLng } from '../types/map';
import { haversineDistance } from './distance';

/**
 * The two neighbouring points the ghost is between `elapsedMs` into its run, and how far between them it is.
 * `from` and `to` are indexes with `points[from].t <= elapsedMs < points[to].t`, found by binary search;
 * `fraction` is 0 at `from` and 1 at `to`. Only valid while the run is under way (after the first point's
 * time and before the last one's), which both callers check first. Assumes `t` is non-decreasing, as the
 * recorder produces.
 */
function segmentAt(points: RoutePoint[], elapsedMs: number): { from: number; to: number; fraction: number } {
  // Invariant: points[from].t <= elapsedMs < points[to].t
  let from = 0;
  let to = points.length - 1;
  while (to - from > 1) {
    const mid = (from + to) >> 1;
    if (points[mid].t <= elapsedMs) from = mid;
    else to = mid;
  }
  const span = points[to].t - points[from].t;
  return { from, to, fraction: span > 0 ? (elapsedMs - points[from].t) / span : 0 };
}

/**
 * Returns where the ghost is `elapsedMs` into its run: the point reached by moving in a straight line between
 * the two recorded points either side of that moment. Clamps to the first point before the run starts and to
 * the last point once it is over. Returns null for an empty route.
 */
export function ghostPositionAt(points: RoutePoint[], elapsedMs: number): LatLng | null {
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (elapsedMs <= first.t) return { lat: first.lat, lng: first.lng };
  if (elapsedMs >= last.t) return { lat: last.lat, lng: last.lng };

  const { from, to, fraction } = segmentAt(points, elapsedMs);
  const a = points[from];
  const b = points[to];
  return { lat: a.lat + (b.lat - a.lat) * fraction, lng: a.lng + (b.lng - a.lng) * fraction };
}

/** Running distance (m) from the first point to each point of a route, so `result[i]` is the distance to `points[i]`. */
export function cumulativeDistances(points: RoutePoint[]): number[] {
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) sum += haversineDistance(points[i - 1], points[i]);
    out.push(sum);
  }
  return out;
}

/**
 * How far along the route the ghost is `elapsedMs` into its run, as a 0..1 fraction of the route's length.
 * Finds the same segment as ghostPositionAt, then blends the distances in `cumulative` (from
 * cumulativeDistances for the same points). Clamps to 0 before the run and 1 after it; 0 for an empty route.
 */
export function ghostProgressAt(points: RoutePoint[], cumulative: number[], elapsedMs: number): number {
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (points.length === 0 || total <= 0) return 0;
  if (elapsedMs <= points[0].t) return 0;
  if (elapsedMs >= points[points.length - 1].t) return 1;

  const { from, to, fraction } = segmentAt(points, elapsedMs);
  return (cumulative[from] + (cumulative[to] - cumulative[from]) * fraction) / total;
}

/**
 * Compares the user to the ghost: finds the route point nearest the user's position and
 * returns how much later (positive) or earlier (negative) the user reached it than the
 * ghost did, plus progress along the route. Returns null for an empty route.
 * Note: nearest-point matching can pick the wrong part of routes that cross themselves.
 */
export function computeGhostDelta(
  route: SavedRoute,
  currentLat: number,
  currentLng: number,
  elapsedMs: number
): GhostDelta | null {
  if (route.points.length === 0) return null;

  let closestIndex = 0;
  let closestDist = Infinity;

  for (let i = 0; i < route.points.length; i++) {
    const p = route.points[i];
    const d = haversineDistance({ lat: currentLat, lng: currentLng }, { lat: p.lat, lng: p.lng });
    if (d < closestDist) {
      closestDist = d;
      closestIndex = i;
    }
  }

  const ghostPoint = route.points[closestIndex];

  return {
    deltaMs: elapsedMs - ghostPoint.t,
    progress: closestIndex / (route.points.length - 1 || 1),
    ghostPosition: { lat: ghostPoint.lat, lng: ghostPoint.lng },
  };
}
