// Small label saying who can see a route: Public (everyone with the app) or Private (you and your friends).
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../constants/ghostTheme';
import type { RouteVisibility } from '../types/route';

/** Shows nothing when the visibility isn't known (for example a route that was never uploaded). */
export default function VisibilityPill({ visibility }: { visibility?: RouteVisibility }) {
  if (!visibility) return null;
  const isPublic = visibility === 'public';
  return (
    <View style={[s.pill, isPublic && s.public]} accessibilityLabel={isPublic ? 'Public route' : 'Private route'}>
      <Ionicons name={isPublic ? 'globe-outline' : 'lock-closed-outline'} size={10} color={colors.text} />
      <Text style={s.text}>{isPublic ? 'Public' : 'Private'}</Text>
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