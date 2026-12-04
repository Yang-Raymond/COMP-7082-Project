// What the Explore sheet shows when there are no routes at all: a hint and two ways to get started.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';

export default function ExploreEmptyState({ onAddFriends, onRecord }: { onAddFriends?: () => void; onRecord?: () => void }) {
  return (
    <View style={{ gap: 12, paddingTop: 4 }}>
      <Text style={s.body}>Add friends to get challenges, or record a route and be the first ghost here.</Text>
      <Pressable style={({ pressed }) => [s.filled, pressed && { opacity: 0.8 }]} onPress={onAddFriends}>
        <Ionicons name="person-add-outline" size={16} color={colors.onPrimary} />
        <Text style={s.filledText}>Add friends</Text>
      </Pressable>
      <Pressable style={({ pressed }) => [s.outlined, pressed && { opacity: 0.7 }]} onPress={onRecord}>
        <Ionicons name="radio-button-on-outline" size={16} color={colors.primary} />
        <Text style={s.outlinedText}>Record a route</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  body: { fontSize: 14, lineHeight: 20, color: colors.muted },
  filled: { height: 48, borderRadius: 24, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  filledText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  outlined: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  outlinedText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
});
