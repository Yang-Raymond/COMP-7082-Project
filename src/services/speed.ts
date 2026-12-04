import type { ActivityType } from '../types/route';
import { haversineDistance } from './distance';
import { MAX_SPEED_MPS } from './fixFilter';

const WINDOW_MS = 5000;

/** Fastest speed held for about 5 seconds, in metres per second. Null when the run is shorter than that. */
export function topSpeed(
  points: { lat: number; lng: number; t: number }[],
  activity: ActivityType
): number | null {
  let best: number | null = null;
  for (let i = 1; i < points.length; i++) {
    let dist = 0;
    // Walk backwards from point i, adding up distance, until the stretch covers the window
    for (let j = i; j > 0; j--) {
      const step = haversineDistance(points[j - 1], points[j]);
      const stepSec = (points[j].t - points[j - 1].t) / 1000;
      // A step faster than the activity's cap is a pause gap, not real movement: stop the stretch here
      if (stepSec <= 0 || step / stepSec > MAX_SPEED_MPS[activity]) break;
      dist += step;

      const dt = points[i].t - points[j - 1].t;
      if (dt >= WINDOW_MS) {
        const speed = dist / (dt / 1000);
        if (best === null || speed > best) best = speed;
        break;
      }
    }
  }
  return best;
}