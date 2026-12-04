// Text styles the profile's pinned list and activity list both use.
import { StyleSheet } from 'react-native';
import { colors } from '../../constants/ghostTheme';

export const profileText = StyleSheet.create({
  name: { fontSize: 22, fontWeight: '800', color: colors.primary },
  date: { fontSize: 11, color: colors.muted },
  empty: { color: colors.muted, fontSize: 14, paddingVertical: 16 },
  link: { fontSize: 14, color: colors.primary },
});
