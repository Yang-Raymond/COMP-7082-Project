// Marker for a ghost during a race: the runner's avatar in a round frame, with an accent ring on the fastest ghost.
// Used as the content of a Mapbox MarkerView in GhostMap.tsx.
import { StyleSheet, View } from 'react-native';
import { colors, shadow } from '../constants/ghostTheme';
import Avatar from './Avatar';

const SIZE = 30;
const RING = 3;

interface Props {
  /** Runner's name, shown as the avatar letter. */
  name: string;
  /** True for the fastest ghost: drawn with an accent ring instead of the plain white one. */
  highlight?: boolean;
}

/** Renders the runner's avatar inside a ring; the ring is accent-coloured when `highlight` is set. */
export default function GhostMarker({ name, highlight = false }: Props) {
  return (
    <View style={[styles.ring, highlight && styles.highlight]}>
      <Avatar name={name} size={SIZE} />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    width: SIZE + RING * 2,
    height: SIZE + RING * 2,
    borderRadius: (SIZE + RING * 2) / 2,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  highlight: { backgroundColor: colors.accent },
});
