// Map pin for a route's start point: a teardrop with the route creator's avatar inside.
// Used as the content of a Mapbox MarkerView on the Home screen map (see GhostMap.tsx).
import { StyleSheet, View } from 'react-native';
import { colors, shadow } from '../constants/ghostTheme';
import Avatar from './Avatar';

const BODY_SIZE = 44;
const INNER_SIZE = 34;
const POINTER_SIZE = 18;
const TIP_EXTENSTION_LENGTH = 8;
const HEIGHT = BODY_SIZE + TIP_EXTENSTION_LENGTH;
const POINTER_HALF_DIAGONAL = (POINTER_SIZE * Math.SQRT2) / 2;

interface Props {
  /** Route creator's username, shown as the avatar letter. Without it the pin shows a plain circle. */
  name?: string;
  /** Creator's photo, drawn over the letter when the app has one. */
  photo?: string | null;
}

/**
 * Renders the teardrop with the creator's avatar: their photo, or the first letter of their name.
 */
export default function RoutePin({ name, photo }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.pointer} />
      <View style={styles.body}>
        {name ? <Avatar name={name} size={INNER_SIZE} photo={photo} /> : <View style={styles.inner} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: BODY_SIZE, height: HEIGHT, alignItems: 'center' },
  body: {
    width: BODY_SIZE,
    height: BODY_SIZE,
    borderRadius: BODY_SIZE / 2,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  inner: { width: INNER_SIZE, height: INNER_SIZE, borderRadius: INNER_SIZE / 2, backgroundColor: colors.lavender },
  pointer: {
    position: 'absolute',
    top: HEIGHT - POINTER_HALF_DIAGONAL - POINTER_SIZE / 2,
    width: POINTER_SIZE,
    height: POINTER_SIZE,
    backgroundColor: colors.bg,
    transform: [{ rotate: '45deg' }],
  },
});
