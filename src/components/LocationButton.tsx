// Round floating locate button overlayed on a map. 
// Tapping it requests location (on Android, prompting to turn location on if it is off using Android's location prompt), recenters the given map and locks it onto the user.
// The locate icon is filled when the map is locked onto the user, and outlined when it is not.
import type { RefObject } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { colors, shadow } from '../constants/ghostTheme';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import type { GhostMapHandle } from '../types/map';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

interface LocationButtonProps {
  /** The map to recenter and lock. */
  mapRef: RefObject<GhostMapHandle | null>;
  /** True while the map's camera is locked onto the user. Drives the icon style. */
  following?: boolean;
}

/**
 * Renders the themed locate button. On press it
 * asks the location provider for a usable location and recenters and locks the map onto the user only if one is
 * available. It is never disabled, so the "turn on location" prompt stays reachable.
 */
export default function LocationButton({ mapRef, following = false }: LocationButtonProps) {
  const { requestLocation } = useCurrentPosition();

  const onPress = async () => {
    if (await requestLocation()) mapRef.current?.recenter();
  };

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Center map on my location"
      accessibilityState={{ selected: following }}
      style={({ pressed }) => [s.btn, shadow, pressed && s.dim]}
    >
      <MaterialIcons
        name={following ? 'my-location' : 'location-searching'}
        size={24}
        color={colors.primary}
      />
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.5 },
});
