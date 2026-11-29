// Ghost race maths: where the ghost is at a given time, how far along the route it is, and how far ahead/behind the user is.
// Pure functions over a saved route's timed points (`RoutePoint.t` is active ms since start, pauses excluded).
import { SavedRoute, GhostDelta, RoutePoint } from '../types/route';
import type { LatLng } from '../types/map';
import { haversineDistance } from './distance';

/**
 * Returns where the ghost is `elapsedMs` into its run. Binary-searches for the segment
 * `points[i].t <= elapsedMs < points[i + 1].t` and linearly interpolates lat/lng inside it.
 * Clamps to the first point before the run starts and to the last point once it is over.
 * Returns null for an empty route. Assumes `t` is non-decreasing, as the recorder produces.
 */
export function ghostPositionAt(points: RoutePoint[], elapsedMs: number): LatLng | null {
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (elapsedMs <= first.t) return { lat: first.lat, lng: first.lng };
  if (elapsedMs >= last.t) return { lat: last.lat, lng: last.lng };

  // Invariant: points[lo].t <= elapsedMs < points[hi].t
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= elapsedMs) lo = mid;
    else hi = mid;
  }

  const a = points[lo];
  const b = points[hi];
  const span = b.t - a.t;
  const f = span > 0 ? (elapsedMs - a.t) / span : 0;
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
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
 * Uses the same segment search and interpolation as ghostPositionAt, applied to `cumulative` (from
 * cumulativeDistances for the same points). Clamps to 0 before the run and 1 after it; 0 for an empty route.
 */
export function ghostProgressAt(points: RoutePoint[], cumulative: number[], elapsedMs: number): number {
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (points.length === 0 || total <= 0) return 0;
  if (elapsedMs <= points[0].t) return 0;
  if (elapsedMs >= points[points.length - 1].t) return 1;

  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= elapsedMs) lo = mid;
    else hi = mid;
  }
  const span = points[hi].t - points[lo].t;
  const f = span > 0 ? (elapsedMs - points[lo].t) / span : 0;
  return (cumulative[lo] + (cumulative[hi] - cumulative[lo]) * f) / total;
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
