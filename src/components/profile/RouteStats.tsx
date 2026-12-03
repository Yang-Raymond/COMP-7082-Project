// The Time and Distance figures under a route on the profile.
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';
import { formatDistanceValue, formatMinSec } from '../../services/format';
import { distanceUnit } from '../../services/units';
import type { SavedRoute } from '../../types/route';

export default function RouteStats({ route }: { route: SavedRoute }) {
  return (
    <View style={s.stats}>
      <Stat label="Time" value={formatMinSec(route.durationMs)} unit="min" />
      <Stat label="Distance" value={formatDistanceValue(route.distanceMeters)} unit={distanceUnit()} />
    </View>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue}>
        {value} <Text style={s.statUnit}>{unit}</Text>
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', marginTop: 10 },
  stat: { minWidth: 88 },
  statLabel: { fontSize: 12, color: colors.muted },
  statValue: { fontSize: 15, fontWeight: '700', color: colors.primary },
  statUnit: { fontSize: 12, fontWeight: '500' },
});
