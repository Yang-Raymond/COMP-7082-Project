// Map pin for a searched place: a classic location pin in the theme's primary colour.
// Used as the content of a Mapbox MarkerView on the Home screen map (see GhostMap.tsx).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { colors, shadow } from '../constants/ghostTheme';

const PIN_SIZE = 40;

/**
 * Renders a classic map pin (Ionicons `location`). It is not pressable. The marker is anchored at `{ x: 0.5, y: 1 }`
 * (bottom-centre of the box) so the pin's tip lands on, or within a few points of, the place's coordinate; the
 * glyph's exact bottom inset depends on the icon font.
 */
export default function PlacePin() {
  return (
    <View style={styles.wrap}>
      <Ionicons name="location" size={PIN_SIZE} color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: PIN_SIZE, height: PIN_SIZE, alignItems: 'center', justifyContent: 'center', ...shadow },
});
