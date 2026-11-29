// Full-screen race countdown shown once the user is at the start point: GPS pill and "Route · Run" on top, a
// large ring with the 3 / 2 / 1 number, the target time and pace, and a Cancel button that leaves the race.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';
import type { GpsLevel } from '../../hooks/useGpsSignal';
import GpsPill from './GpsPill';

const RING = 240;

interface Props {
  level: GpsLevel;
  /** Header text on the right, "name · activity type". */
  routeLabel: string;
  /** The number to show (3, 2 or 1). */
  count: number;
  /** Line under the ring, e.g. "target time · pace". */
  targetLabel: string;
  onCancel: () => void;
}

/** The countdown screen. The caller owns the ticking (useRaceStart); this only draws it. */
export default function CountdownView({ level, routeLabel, count, targetLabel, onCancel }: Props) {
  return (
    <View style={s.root}>
      <View style={s.top}>
        <GpsPill level={level} />
        <Text style={s.route} numberOfLines={1}>
          {routeLabel}
        </Text>
      </View>
      <View style={s.center}>
        <View style={s.ring}>
          <Text style={s.count} accessibilityLiveRegion="polite">
            {count}
          </Text>
        </View>
        <Text style={s.target}>{targetLabel}</Text>
      </View>
      <Pressable style={s.cancel} onPress={onCancel} accessibilityRole="button">
        <Text style={s.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 50, paddingHorizontal: 16, paddingBottom: 24 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  route: { flex: 1, textAlign: 'right', fontSize: 14, color: colors.muted },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 10, borderColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 120, fontWeight: '800', color: colors.primary },
  target: { fontSize: 16, color: colors.muted },
  cancel: { height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 18, fontWeight: '700', color: colors.onPrimary },
});
