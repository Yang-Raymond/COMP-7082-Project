// Small status shown inside a username field: spinner while checking, "Available" tick, or "Taken".
// Shared by AuthScreen and GoogleUsernameScreen.
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { A } from './authTheme';
import type { NameState } from './useUsernameAvailability';

/** Renders the badge for a username check state. Returns undefined while idle so the field shows nothing. */
export default function UsernameBadge({ state }: { state: NameState }) {
  if (state === 'checking') return <ActivityIndicator size="small" color={A.muted} />;
  if (state === 'available') {
    return (
      <View style={s.badge}>
        <Ionicons name="checkmark" size={13} color={A.green} />
        <Text style={[s.text, { color: A.green }]}>Available</Text>
      </View>
    );
  }
  if (state === 'taken') return <Text style={[s.text, { color: A.red }]}>Taken</Text>;
  return undefined;
}

const s = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  text: { fontSize: 12, fontWeight: '700' },
});
