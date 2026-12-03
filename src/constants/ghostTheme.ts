// Central colour palette and shadow style for GhostRacer.
// Palette: https://coolors.co/d4dcff-7d83ff-007fff-1affd5-590925
// All screens/components must read colours from here instead of hardcoding hex values.

import { Platform } from 'react-native';

/** The fixed-width font for times and numbers, so digits don't shift as they change. */
export const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const colors = {
  primary: '#590925',
  primaryDark: '#3d0619',
  onPrimary: '#fbfbfb',
  mint: '#1AFFD5',
  lavender: '#D4DCFF',
  accent: '#7D83FF',
  bg: '#fbfbfb',
  text: '#2a0412',
  muted: '#6b6370',
  border: '#e3e7ff',
  fieldBg: '#f5f7ff',
  chipActive: '#D4DCFF',
  blue: '#007FFF',
  ahead: '#0f9d75',
  behind: '#c62828',
  warning: '#b26a00',
  warningBg: '#fff4e0', // background of an "expiring soon" card
  warningBorder: '#f0d49a',
  track: '#e9ecff', // background of the segmented tabs' track
  surface: '#ffffff', // white pills and cards that sit on the bg (e.g. GPS pill, Pause button)
  teal: '#2de0c0', // "ahead" banner background (dark text on top)
  alert: '#d32f2f', // GPS-lost banner background (light text on top)
  scrim: 'rgba(42, 4, 18, 0.5)', // dimmed backdrop behind modals and bottom sheets
};

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.15,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
};
