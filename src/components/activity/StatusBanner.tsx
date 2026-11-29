// Banner drawn over the top of the map card: teal "ahead", maroon "behind" or red "GPS lost / off route" alert,
// with a title, a subtitle and an optional big value on the right (the time gap).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';

export type StatusBannerVariant = 'ahead' | 'behind' | 'alert';

interface Props {
  variant: StatusBannerVariant;
  title: string;
  subtitle: string;
  value?: string;
}

const BG: Record<StatusBannerVariant, string> = { ahead: colors.teal, behind: colors.primary, alert: colors.alert };

/** Rounded full-width banner; ahead uses dark text, behind and alert use light text (alert adds a warning icon). */
export default function StatusBanner({ variant, title, subtitle, value }: Props) {
  const fg = variant === 'ahead' ? colors.text : colors.onPrimary;
  return (
    <View style={[s.root, { backgroundColor: BG[variant] }]} accessibilityRole="alert">
      {variant === 'alert' && <Ionicons name="warning" size={24} color={fg} />}
      <View style={s.texts}>
        <Text style={[s.title, { color: fg }]}>{title}</Text>
        <Text style={[s.subtitle, { color: fg }]}>{subtitle}</Text>
      </View>
      {value !== undefined && <Text style={[s.value, { color: fg }]}>{value}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12 },
  texts: { flex: 1 },
  title: { fontSize: 16, fontWeight: '700' },
  subtitle: { fontSize: 13, opacity: 0.9 },
  value: { fontSize: 28, fontWeight: '800' },
});
