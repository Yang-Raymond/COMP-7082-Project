// The profile's "All activities" tab: every route of mine, with who can see it and a Publish link for phone-only ones.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';
import { formatDateTime } from '../../services/format';
import type { RouteVisibility, SavedRoute } from '../../types/route';
import VisibilityPill from '../VisibilityPill';
import RouteStats from './RouteStats';
import { profileText } from './styles';
import { isPhoneOnly, isUploaded } from '../../services/routeInfo';

interface Props {
  routes: SavedRoute[];
  /** The route whose visibility is being saved, or null. While one is being saved none can be changed. */
  changingId: string | null;
  onChangeVisibility: (route: SavedRoute, visibility: RouteVisibility) => void;
  onPublish: (route: SavedRoute) => void;
}

export default function ActivityList({ routes, changingId, onChangeVisibility, onPublish }: Props) {
  if (routes.length === 0) {
    return <Text style={[profileText.empty, { paddingHorizontal: 14 }]}>No activities yet. Tap Record to make your first one.</Text>;
  }
  return (
    <>
      {routes.map((r) => (
        <View key={r.id} style={s.activity}>
          <Text style={profileText.name} numberOfLines={1}>{r.name}</Text>
          <Text style={profileText.date}>{formatDateTime(r.createdAt)}{uploadLabel(r)}</Text>
          {isUploaded(r) && (
            <View style={s.visRow}>
              <Text style={s.visLabel}>Visibility</Text>
              <VisibilityChoice
                value={r.visibility ?? 'private'}
                disabled={changingId !== null}
                onChange={(v) => onChangeVisibility(r, v)}
              />
            </View>
          )}
          {isPhoneOnly(r) && (
            <View style={s.visRow}>
              <VisibilityPill local />
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => onPublish(r)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Publish ${r.name}`}>
                <Text style={profileText.link}>Publish</Text>
              </Pressable>
            </View>
          )}
          <RouteStats route={r} />
        </View>
      ))}
    </>
  );
}

const VISIBILITY_CHOICES = [
  { value: 'private', label: 'Private', icon: 'lock-closed-outline' },
  { value: 'public', label: 'Public', icon: 'globe-outline' },
] as const;

/** Two side-by-side options for who can see an uploaded route. The current one is filled in. */
function VisibilityChoice({
  value,
  disabled,
  onChange,
}: {
  value: RouteVisibility;
  disabled: boolean;
  onChange: (v: RouteVisibility) => void;
}) {
  return (
    <View style={[s.choice, disabled && { opacity: 0.5 }]} accessibilityRole="radiogroup">
      {VISIBILITY_CHOICES.map((c) => {
        const on = c.value === value;
        return (
          <Pressable
            key={c.value}
            style={[s.choiceItem, on && s.choiceItemOn]}
            onPress={() => !on && onChange(c.value)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled }}
            accessibilityLabel={c.value === 'public' ? 'Everyone can see it' : 'Only you and your friends can see it'}
          >
            <Ionicons name={c.icon} size={13} color={on ? colors.onPrimary : colors.text} />
            <Text style={[s.choiceText, on && { color: colors.onPrimary }]}>{c.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** " · Uploaded" and so on for "Save & Challenge" routes; nothing for routes kept on the phone. */
function uploadLabel(route: SavedRoute): string {
  switch (route.upload?.state) {
    case 'done':
      return ' · Uploaded';
    case 'pending':
      return ' · Waiting to upload';
    case 'failed':
      return ` · Upload failed: ${route.upload.error}`;
    default:
      return '';
  }
}

const s = StyleSheet.create({
  activity: { paddingHorizontal: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  visRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  visLabel: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.muted },
  choice: { flexDirection: 'row', padding: 3, borderRadius: 999, backgroundColor: colors.track },
  choiceItem: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  choiceItemOn: { backgroundColor: colors.primary },
  choiceText: { fontSize: 12, fontWeight: '700', color: colors.text },
});
