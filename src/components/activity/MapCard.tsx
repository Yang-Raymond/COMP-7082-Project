// Rounded map card used by the race and record screens: clips its map child to a ~24 px radius, fills the
// space left by the other controls (never shorter than MIN_HEIGHT, so the stats and buttons keep their room), overlays an optional banner across its top edge and an optional control (the locate
// button) in its bottom-right corner.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';

/** The card grows to fill the free space but never shrinks below this height (px). */
const MIN_HEIGHT = 160;
const RADIUS = 24;
const BANNER_INSET = 8;

interface Props {
  /** The map fills the card. */
  children: ReactNode;
  /** Banner (StatusBanner) drawn over the top of the map, or null. */
  banner?: ReactNode;
  /** Control (e.g. LocationButton) drawn in the bottom-right corner, or null. */
  corner?: ReactNode;
}

/** Rounded, clipped container for the map with a banner slot over its top edge and a corner slot at the bottom right. */
export default function MapCard({ children, banner, corner }: Props) {
  return (
    <View style={s.card}>
      <View style={StyleSheet.absoluteFill}>{children}</View>
      {corner ? <View style={s.corner}>{corner}</View> : null}
      {banner ? <View style={[s.banner, { pointerEvents: 'none' } as object]}>{banner}</View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flex: 1, minHeight: MIN_HEIGHT, borderRadius: RADIUS, overflow: 'hidden', backgroundColor: colors.track },
  corner: { position: 'absolute', right: 12, bottom: 12 },
  banner: { position: 'absolute', top: BANNER_INSET, left: BANNER_INSET, right: BANNER_INSET },
});
