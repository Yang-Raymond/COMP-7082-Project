// Small label saying who can see a route: Public (everyone with the app), Private (you and your friends),
// or Only you (saved on this phone and never uploaded).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../constants/ghostTheme';
import type { RouteVisibility } from '../types/route';

const LOOK = {
  public: { icon: 'globe-outline', label: 'Public' },
  private: { icon: 'lock-closed-outline', label: 'Private' },
  local: { icon: 'phone-portrait-outline', label: 'Only you' },
} as const;

interface Props {
  visibility?: RouteVisibility;
  /** True for a route that only exists on this phone. Used when there is no visibility. */
  local?: boolean;
}

/** Shows nothing when the visibility isn't known and the route isn't marked as phone-only. */
export default function VisibilityPill({ visibility, local = false }: Props) {
  if (!visibility && !local) return null;
  const kind = visibility ?? 'local';
  const { icon, label } = LOOK[kind];
  return (
    <View style={[s.pill, kind === 'public' && s.public]} accessibilityLabel={`${label} route`}>
      <Ionicons name={icon} size={10} color={colors.text} />
      <Text style={s.text}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.fieldBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  public: { backgroundColor: colors.lavender, borderColor: colors.lavender },
  text: { fontSize: 10, fontWeight: '700', color: colors.text },
});
