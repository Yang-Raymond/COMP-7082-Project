// Settings: distance units, notifications, and log out. Opens from the gear on the You tab.
// If the phone's notification permission is off, the Notifications page says so and links to system settings.
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../constants/ghostTheme';
import { useSettings } from '../hooks/useSettings';
import { getPushPermission, type PushPermission } from '../services/notifications';
import type { NotificationPrefs } from '../services/settings';

interface Props {
  userId: number;
  onBack: () => void;
  onLogout: () => void;
  /** Only passed when the person has a profile photo to remove. */
  onRemovePhoto?: () => void;
}

const OFF_TRACK = '#8A8DB5';

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <>
      <Pressable onPress={onBack} hitSlop={10} accessibilityLabel="Back" style={s.back}>
        <Ionicons name="arrow-back" size={22} color={colors.text} />
      </Pressable>
      <Text style={s.title}>{title}</Text>
    </>
  );
}

function ToggleRow({ label, sub, value, onChange, last }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  return (
    <View style={[s.row, !last && s.rowLine]}>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: OFF_TRACK, true: colors.primary }}
        thumbColor="#fff"
        accessibilityLabel={label}
      />
    </View>
  );
}

export default function SettingsScreen({ userId, onBack, onLogout, onRemovePhoto }: Props) {
  const insets = useSafeAreaInsets();
  const { settings, update, error } = useSettings(userId);
  const [permission, setPermission] = useState<PushPermission>('unavailable');
  const [page, setPage] = useState<'main' | 'notifications'>('main');
  const n = settings.notifications;

  // Check the phone's notification permission whenever the Notifications page opens
  useEffect(() => {
    if (page === 'notifications') getPushPermission().then(setPermission);
  }, [page]);
  const setN = (k: keyof NotificationPrefs) => (v: boolean) => update({ notifications: { [k]: v } });

  if (page === 'notifications') {
    return (
      <View style={[s.root, { paddingTop: insets.top + 12 }]}>
        <Header title="Notifications" onBack={() => setPage('main')} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
          {permission === 'denied' && (
            <View style={s.notice}>
              <Text style={s.noticeText}>Notifications are turned off for GhostRacer on this phone, so none will arrive.</Text>
              <Pressable onPress={() => Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
                <Text style={s.noticeLink}>Open settings</Text>
              </Pressable>
            </View>
          )}
          {error ? <Text style={s.errorText}>{error}</Text> : null}
          <Text style={s.section}>Races</Text>
          <View style={s.card}>
            <ToggleRow label="New challenges" sub="When a friend challenges you" value={n.newChallenges} onChange={setN('newChallenges')} />
            <ToggleRow label="Record taken" sub="Someone beats your time" value={n.recordTaken} onChange={setN('recordTaken')} />
            <ToggleRow label="Expiring soon" sub="6 hours before a challenge ends" value={n.expiringSoon} onChange={setN('expiringSoon')} last />
          </View>
          <Text style={s.section}>Social</Text>
          <View style={s.card}>
            <ToggleRow label="Friend requests" value={n.friendRequests} onChange={setN('friendRequests')} last />
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[s.root, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <Header title="Settings" onBack={onBack} />

      <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
        <Text style={s.section}>Racing</Text>
        <View style={s.card}>
          <View style={s.row}>
            <Ionicons name="speedometer-outline" size={18} color={colors.primary} />
            <Text style={[s.rowLabel, { flex: 1 }]}>Units</Text>
            <View style={s.segment}>
              {(['km', 'mi'] as const).map((u) => (
                <Pressable key={u} style={[s.segBtn, settings.units === u && s.segOn]} onPress={() => update({ units: u })} accessibilityRole="button" accessibilityState={{ selected: settings.units === u }}>
                  <Text style={[s.segText, settings.units === u && { color: colors.text, fontWeight: '700' }]}>{u}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Text style={s.section}>Alerts</Text>
        <View style={s.card}>
          <Pressable style={s.row} onPress={() => setPage('notifications')} accessibilityRole="button">
            <Ionicons name="notifications-outline" size={18} color={colors.primary} />
            <Text style={[s.rowLabel, { flex: 1 }]}>Notifications</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>
        </View>

        {onRemovePhoto && (
          <>
            <Text style={s.section}>Profile</Text>
            <View style={s.card}>
              <Pressable style={s.row} onPress={onRemovePhoto} accessibilityRole="button">
                <Ionicons name="trash-outline" size={18} color={colors.primary} />
                <Text style={[s.rowLabel, { flex: 1 }]}>Remove profile photo</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>

      <Pressable onPress={onLogout} hitSlop={10} style={s.logout} accessibilityRole="button">
        <Text style={s.logoutText}>Log out</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16 },
  back: { alignSelf: 'flex-start', paddingVertical: 4, marginBottom: 12 },
  title: { fontSize: 34, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, color: colors.text, marginBottom: 8 },
  section: { fontSize: 11, color: colors.muted, marginTop: 14, marginBottom: 6, marginLeft: 2 },
  card: { backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowLabel: { fontSize: 14, color: colors.text },
  rowSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  segment: { flexDirection: 'row', backgroundColor: '#E4E6F6', borderRadius: 10, padding: 3 },
  segBtn: { minWidth: 44, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  segOn: { backgroundColor: '#fff' },
  segText: { fontSize: 13, color: colors.muted },
  notice: { backgroundColor: colors.warningBg, borderColor: colors.warningBorder, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 8, gap: 6 },
  noticeText: { fontSize: 13, color: colors.warning },
  noticeLink: { fontSize: 13, fontWeight: '700', color: colors.primary },
  errorText: { fontSize: 13, color: colors.behind, marginTop: 8 },
  logout: { alignSelf: 'center', paddingVertical: 14, paddingHorizontal: 24 },
  logoutText: { fontSize: 15, fontWeight: '700', color: colors.text },
});