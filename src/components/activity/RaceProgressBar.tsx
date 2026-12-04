// Race progress track: a thin rounded bar filled up to the user's position, with a blue dot for the user and a
// small avatar marker for each ghost, all placed by their fraction (0..1) of the route. The fastest ghost
// (`highlight`) has an accent ring and is drawn above the other ghosts.
import { StyleSheet, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';
import Avatar from '../Avatar';

const MARKER = 20;
const TRACK_H = 6;

const AVATAR = MARKER - 4;

/** One ghost on the track. */
export interface BarGhost {
  id: string;
  /** Runner's name, for the avatar letter and colour. */
  name: string;
  /** Ghost's progress along the route, 0..1. */
  progress: number;
  /** True for the fastest ghost. */
  highlight: boolean;
}

interface Props {
  /** User's progress along the route, 0..1. */
  me: number;
  /** The ghosts racing the user. */
  ghosts: BarGhost[];
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

/** Track with fill up to `me`, the user dot, and one avatar marker per ghost (highlighted last, so it sits on top). Inputs are clamped to 0..1. */
export default function RaceProgressBar({ me, ghosts }: Props) {
  const m = clamp01(me);
  const ordered = [...ghosts].sort((a, b) => Number(a.highlight) - Number(b.highlight));
  return (
    <View style={s.root} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(m * 100) }}>
      <View style={s.inner}>
        <View style={s.track} />
        <View style={[s.fill, { width: `${m * 100}%` }]} />
        {ordered.map((g) => (
          <View key={g.id} style={[s.marker, g.highlight && s.highlightMarker, { left: `${clamp01(g.progress) * 100}%` }]}>
            <Avatar name={g.name} size={AVATAR} />
          </View>
        ))}
        <View style={[s.marker, s.meMarker, { left: `${m * 100}%` }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { height: MARKER, paddingHorizontal: MARKER / 2, justifyContent: 'center' },
  inner: { height: MARKER, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: TRACK_H, borderRadius: TRACK_H / 2, backgroundColor: colors.track },
  fill: { position: 'absolute', left: 0, height: TRACK_H, borderRadius: TRACK_H / 2, backgroundColor: colors.primary },
  marker: { position: 'absolute', width: MARKER, height: MARKER, marginLeft: -MARKER / 2, borderRadius: MARKER / 2, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  meMarker: { backgroundColor: colors.blue },
  highlightMarker: { backgroundColor: colors.accent },
});
