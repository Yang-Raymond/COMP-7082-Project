// Smooths a recorded path for drawing only. The saved points are never changed.
import type { LatLng } from '../types/map';

/** Points on each side that are averaged with a point. 2 gives a 5-point window. */
const DEFAULT_RADIUS = 2;

/**
 * Returns a copy of `points` where each point is the average of itself and its neighbours.
 * The window shrinks near the ends, so the first and last points stay exactly where they were.
 */
export function smoothPath(points: LatLng[], radius = DEFAULT_RADIUS): LatLng[] {
  if (points.length < 3 || radius < 1) return points;
  const last = points.length - 1;
  return points.map((p, i) => {
    const r = Math.min(radius, i, last - i);
    if (r === 0) return p;
    let lat = 0;
    let lng = 0;
    for (let j = i - r; j <= i + r; j++) {
      lat += points[j].lat;
      lng += points[j].lng;
    }
    const n = 2 * r + 1;
    return { lat: lat / n, lng: lng / n };
  });
}
