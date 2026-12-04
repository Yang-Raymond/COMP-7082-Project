// Location gate: shown full-screen when the user tries to record or race but location is not usable. "Allow location" asks the system (permission, then the Android "turn on
// location" dialog). Once location is usable it calls onAllow. When the system can't prompt it opens the app's Settings instead. "Not now" calls onNotNow.
import React, { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GhostMap from '../components/GhostMap';
import { DEMO_ROUTE } from '../constants/demoRoute';
import { colors } from '../constants/ghostTheme';
import { useCurrentPosition } from '../hooks/useCurrentPosition';

interface Props {
  /** Called once location is usable. */
  onAllow: () => void;
  /** Called when the user dismisses the screen without allowing. */
  onNotNow: () => void;
}

/**
 * Illustration: the same Mapbox map area as the onboarding screen (fitted to the sample route, with no route line
 * or ghost drawn), not interactive, with two translucent maroon rings and a maroon dot with a white ring on top.
 */
function MapIllustration() {
  return (
    <View style={s.card}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GhostMap initialBounds={DEMO_ROUTE} interactive={false} showUser={false} />
      </View>
      <View style={s.center} pointerEvents="none">
        <View style={s.ringOuter} />
        <View style={s.ringInner} />
        <View style={s.dot} />
      </View>
    </View>
  );
}

/**
 * The location prompt screen. Allow: if permission was already permanently denied before this tap, opens the app's
 * Settings. Otherwise requests location through the provider and calls onAllow on success. If permission is granted
 * but services are still off on iOS (which can't prompt for that), opens Settings. Declining a prompt just shown
 * (permission, or Android's "turn on location" dialog) stays here. The next tap goes to Settings if needed.
 */
export default function LocationPermissionScreen({ onAllow, onNotNow }: Props) {
  const insets = useSafeAreaInsets();
  const { requestLocation } = useCurrentPosition();
  const [busy, setBusy] = useState(false);

  /** Handles "Allow location": prompt, continue when usable, otherwise send the user to Settings if needed. */
  const allow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const before = await Location.getForegroundPermissionsAsync();
      if (!before.granted && before.canAskAgain === false) {
        await Linking.openSettings();
        return;
      }
      if (await requestLocation()) {
        onAllow();
        return;
      }
      if (Platform.OS === 'ios' && (await Location.getForegroundPermissionsAsync()).granted) {
        await Linking.openSettings();
      }
    } catch {
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[s.root, { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 20) }]}>
      <View style={s.top}>
        <MapIllustration />
        <Text style={s.title}>Your ghosts live on the map</Text>
        <Text style={s.body}>
          We use your location to record routes and find challenges near you. Nothing is shared until you post a run.
        </Text>
      </View>

      <View>
        <Pressable
          style={[s.primary, busy && { opacity: 0.6 }]}
          onPress={allow}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Allow location"
        >
          <Text style={s.primaryText}>Allow location</Text>
        </Pressable>
        <Pressable onPress={onNotNow} hitSlop={10} style={s.secondary} accessibilityRole="button">
          <Text style={s.secondaryText}>Not now</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, justifyContent: 'space-between' },
  top: { flex: 1 },
  card: { height: 290, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.border, marginBottom: 28 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ringOuter: { position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: colors.primary, opacity: 0.1 },
  ringInner: { position: 'absolute', width: 100, height: 100, borderRadius: 50, backgroundColor: colors.primary, opacity: 0.2 },
  dot: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primary, borderWidth: 5, borderColor: colors.surface },
  title: { fontSize: 34, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, color: colors.text, marginBottom: 12 },
  body: { fontSize: 16, lineHeight: 23, color: colors.muted, marginBottom: 16 },
  bullet: { fontSize: 15, lineHeight: 22, color: colors.text, marginLeft: 10, marginBottom: 4 },
  primary: { height: 52, borderRadius: 26, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: colors.onPrimary, fontSize: 16, fontWeight: '600' },
  secondary: { alignItems: 'center', paddingVertical: 14 },
  secondaryText: { fontSize: 15, fontWeight: '700', color: colors.text },
});
