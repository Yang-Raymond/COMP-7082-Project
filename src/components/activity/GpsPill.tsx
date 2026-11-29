// "GPS strong / weak / lost" pill shown at the top of the race and record screens, with a small
// signal-bars icon whose lit bars and colour follow the level.
import { StyleSheet, Text, View } from 'react-native';
import { colors, shadow } from '../../constants/ghostTheme';
import type { GpsLevel } from '../../hooks/useGpsSignal';

const LABEL: Record<GpsLevel, string> = { strong: 'GPS strong', weak: 'GPS weak', lost: 'GPS lost' };
const LIT_BARS: Record<GpsLevel, number> = { strong: 3, weak: 2, lost: 1 };
const BAR_COLOR: Record<GpsLevel, string> = { strong: colors.ahead, weak: colors.warning, lost: colors.behind };
const BAR_HEIGHTS = [6, 10, 14];

/** White pill with the signal-bars icon (3/2/1 bars lit in green/orange/red) and the level's label. */
export default function GpsPill({ level }: { level: GpsLevel }) {
  return (
    <View style={[s.pill, shadow]} accessibilityRole="text" accessibilityLabel={LABEL[level]}>
      <View style={s.bars}>
        {BAR_HEIGHTS.map((h, i) => (
          <View
            key={h}
            style={[s.bar, { height: h, backgroundColor: i < LIT_BARS[level] ? BAR_COLOR[level] : colors.border }]}
          />
        ))}
      </View>
      <Text style={s.text}>{LABEL[level]}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 },
  bar: { width: 3, borderRadius: 1.5 },
  text: { fontSize: 14, fontWeight: '600', color: colors.text },
});
