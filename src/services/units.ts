// The distance unit the person chose in Settings (km or mi), kept in one place so every screen and every
// formatting helper agrees. The unit is loaded when the app starts (see AppShell) and changed from Settings.
// Distances are always stored and sent in metres; only what's shown changes.
import { useSyncExternalStore } from 'react';
import type { Units } from './settings';

const METERS_PER_MILE = 1609.344;
const FEET_PER_METER = 3.28084;

let current: Units = 'km';
const listeners = new Set<() => void>();

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

export const getUnits = (): Units => current;

export function setUnits(units: Units) {
  if (units === current) return;
  current = units;
  listeners.forEach((l) => l());
}

/** Re-renders the component when the unit changes. */
export function useUnits(): Units {
  return useSyncExternalStore(subscribe, getUnits, getUnits);
}

/** Metres in one km or one mile. */
export const metersPerUnit = () => (current === 'mi' ? METERS_PER_MILE : 1000);

/** "km" or "mi", for labels next to a distance. */
export const distanceUnit = () => current;

/** "min/km" or "min/mi", for labels next to a pace. */
export const paceUnit = () => `min/${current}`;

/** Climb: whole metres, or feet when the unit is miles. */
export function formatElevation(meters: number): string {
  return current === 'mi' ? `${Math.round(meters * FEET_PER_METER)} ft` : `${Math.round(meters)} m`;
}