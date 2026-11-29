// Big monospace timer with a row of three labelled stats under it (small muted label over a bold value and
// unit), shared by the race and record screens.
import { Platform, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export interface LiveStat {
  label: string;
  value: string;
  unit?: string;
}

interface Props {
  /** Timer text. */
  timer: string;
  /** The stats row. Omitted before the race starts to show the timer alone. */
  stats?: LiveStat[];
}

/** Renders the timer and the stats row. */
export default function LiveStats({ timer, stats = [] }: Props) {
  return (
    <View style={s.root}>
      <Text style={s.timer} numberOfLines={1} adjustsFontSizeToFit>
        {timer}
      </Text>
      {stats.length > 0 && (
      <View style={s.row}>
        {stats.map((st) => (
          <View key={st.label} style={s.stat}>
            <Text style={s.label}>{st.label}</Text>
            <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit>
              {st.value}
              {st.unit ? <Text style={s.unit}> {st.unit}</Text> : null}
            </Text>
          </View>
        ))}
      </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { alignItems: 'center', gap: 8 },
  timer: { fontFamily: MONO, fontSize: 80, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignSelf: 'stretch' },
  stat: { flex: 1, alignItems: 'center' },
  label: { fontSize: 13, color: colors.muted },
  value: { fontSize: 22, fontWeight: '700', color: colors.text },
  unit: { fontSize: 13, fontWeight: '500', color: colors.muted },
});
