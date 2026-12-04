// The profile's "Pinned activities" tab: the pinned route cards, and the picker for pinning another one.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/ghostTheme';
import { formatDateTime } from '../../services/format';
import type { SavedRoute } from '../../types/route';
import RouteSketch from '../RouteSketch';
import RouteStats from './RouteStats';
import { profileText } from './styles';

interface Props {
  /** All of my routes. */
  routes: SavedRoute[];
  /** Ids of the pinned ones, in the order they are shown. */
  pinned: string[];
  onChangePins: (ids: string[]) => void;
}

export default function PinnedSection({ routes, pinned, onChangePins }: Props) {
  const [picking, setPicking] = useState(false);
  // A pinned route that was deleted from Home just drops out here
  const pinnedRoutes = pinned.flatMap((id) => routes.filter((r) => r.id === id));
  const unpinned = routes.filter((r) => !pinned.includes(r.id));

  const picker = (
    <View style={s.picker}>
      <View style={s.pickerHead}>
        <Text style={s.pickerTitle}>Choose an activity</Text>
        <Pressable onPress={() => setPicking(false)} hitSlop={8}>
          <Text style={profileText.link}>Cancel</Text>
        </Pressable>
      </View>
      {unpinned.length === 0 ? (
        <Text style={profileText.empty}>
          {routes.length === 0 ? 'Record an activity first, then pin it here.' : 'All your activities are pinned.'}
        </Text>
      ) : (
        unpinned.map((r) => (
          <Pressable
            key={r.id}
            style={s.pickRow}
            onPress={() => {
              onChangePins([...pinned, r.id]);
              setPicking(false);
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.pickName} numberOfLines={1}>{r.name}</Text>
              <Text style={profileText.date}>{formatDateTime(r.createdAt)}</Text>
            </View>
            <RouteSketch points={r.points} width={56} height={36} />
          </Pressable>
        ))
      )}
    </View>
  );

  return (
    <View style={s.pinWrap}>
      {pinnedRoutes.length === 0 && !picking && (
        <View style={s.pinEmpty}>
          <Ionicons name="pin-outline" size={28} color={colors.muted} />
          <Text style={s.pinEmptyText}>Pin your favourite activities to show them off here.</Text>
        </View>
      )}
      {pinnedRoutes.map((r) => (
        <PinnedCard key={r.id} route={r} onUnpin={() => onChangePins(pinned.filter((id) => id !== r.id))} />
      ))}
      {picking ? (
        picker
      ) : (
        <Pressable style={s.pinBtn} onPress={() => setPicking(true)}>
          <Text style={s.pinBtnText}>+ Pin an activity</Text>
        </Pressable>
      )}
    </View>
  );
}

function PinnedCard({ route, onUnpin }: { route: SavedRoute; onUnpin: () => void }) {
  const [width, setWidth] = useState(0);
  const sketchW = width - 32;
  return (
    <View style={s.pinCard} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[s.pinSketch, { height: Math.max(sketchW * 0.7, 120) }]}>
        {sketchW > 0 && <RouteSketch points={route.points} width={sketchW} height={sketchW * 0.7} />}
      </View>
      <Pressable style={s.unpin} onPress={onUnpin} hitSlop={8} accessibilityLabel={`Unpin ${route.name}`}>
        <Ionicons name="close" size={18} color={colors.primary} />
      </Pressable>
      <Text style={profileText.name} numberOfLines={1}>{route.name}</Text>
      <Text style={profileText.date}>{formatDateTime(route.createdAt)}</Text>
      <RouteStats route={route} />
    </View>
  );
}

const s = StyleSheet.create({
  pinWrap: { paddingHorizontal: 30, paddingTop: 22, gap: 16 },
  pinEmpty: {
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: colors.fieldBg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 32,
  },
  pinEmptyText: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  pinCard: { borderRadius: 16, backgroundColor: colors.fieldBg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 2 },
  pinSketch: { alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  unpin: { position: 'absolute', top: 10, right: 10 },
  pinBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBtnText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  picker: { borderRadius: 12, borderWidth: 1, borderColor: colors.lavender, paddingHorizontal: 14, paddingVertical: 10 },
  pickerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  pickName: { fontSize: 15, fontWeight: '600', color: colors.primary },
});
