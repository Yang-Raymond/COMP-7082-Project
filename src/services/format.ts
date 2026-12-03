// Small display helpers shared by the screens: clock and race times, running pace, distances, dates (including the default route name), and relative times
// such as "2h ago" or "5h left", and the "To A, B +N" recipient naming used by the challenge cards. The relative-time helpers take an optional `now` so they can be unit tested.
// Distances and paces follow the unit chosen in Settings (km or mi); see services/units.ts. The default is km.
import { metersPerUnit } from './units';

const pad = (n: number) => String(n).padStart(2, '0');
/** Distance (m) below which formatPace shows a placeholder. */
const MIN_PACE_METERS = 10;


/** Elapsed time as mm:ss, or h:mm:ss from one hour up, e.g. 83000 -> "01:23". */
export function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

/** 8:32 — for "time to beat" style labels. */
export function formatMinSec(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/**
 * Average pace as m:ss per km (or per mile), e.g. 383000 ms over 1000 m -> "6:23" in km. Returns "--:--" until at least
 * MIN_PACE_METERS have been covered or when no time has passed.
 */
export function formatPace(ms: number, meters: number): string {
  if (meters < MIN_PACE_METERS || ms <= 0) return '--:--';
  const secPerUnit = Math.round(ms / 1000 / (meters / metersPerUnit()));
  return `${Math.floor(secPerUnit / 60)}:${pad(secPerUnit % 60)}`;
}

/**
 * Meters as kilometres (or miles, when Settings says so) with two decimals and no unit, e.g. 4560 -> "4.56".
 * Put distanceUnit() from services/units.ts next to it for the label.
 */
export function formatDistanceValue(meters: number): string {
  return (meters / metersPerUnit()).toFixed(2);
}

/** Default route name from a timestamp: local time, 24 h, zero-padded, e.g. "2026-11-28 14:05". */
export function formatRouteDateName(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** November 6, 2026 at 10:49 AM */
export function formatDateTime(ms: number): string {
  const d = new Date(ms);
  const date = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${date} at ${time}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** how long ago `ms` was, measured from `now`. */
export function timeAgo(ms: number, now: number = Date.now()): string {
  const m = Math.max(0, Math.round((now - ms) / MINUTE));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/**
 * How long until a deadline `ms` (a time in milliseconds), measured from `now`.
 * Rounds down so it never promises more time than there is. A deadline that has passed reads "expired".
 */
export function formatTimeLeft(ms: number, now: number = Date.now()): string {
  const left = ms - now;
  if (left <= 0) return 'expired';
  if (left < HOUR) return `${Math.max(1, Math.floor(left / MINUTE))}m left`;
  if (left < DAY) return `${Math.floor(left / HOUR)}h left`;
  return `${Math.floor(left / DAY)}d left`;
}

/**
 * A signed time difference as m:ss with a real minus sign eg. -9000 -> "−0:09".
 * Negative means faster (ahead), positive means slower (behind).
 */
export function formatDelta(ms: number): string {
  const s = Math.round(Math.abs(ms) / 1000);
  if (s === 0) return '0:00';
  return `${ms < 0 ? '\u2212' : '+'}${Math.floor(s / 60)}:${pad(s % 60)}`;
}

const SHOWN_NAMES = 2; // names spelled out before "+N"
const SHOWN_AVATARS = 3; // avatars drawn in a stack

/** "user1", "user1, user2" or "user1, user2 +1": the recipients' names, at most two spelled out. */
export function recipientNames(names: string[]): string {
  const shown = names.slice(0, SHOWN_NAMES).join(', ');
  return names.length > SHOWN_NAMES ? `${shown} +${names.length - SHOWN_NAMES}` : shown;
}

/** The names whose avatars are drawn in the overlapping stack next to recipientNames (at most three). */
export function recipientAvatarNames(names: string[]): string[] {
  return names.slice(0, SHOWN_AVATARS);
}