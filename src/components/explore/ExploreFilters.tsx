// The top of the Explore screen: the search bar and the row of filter chips (All, Run, Ride, Friends, Public, Mine).
// Tapping a lit chip turns it off; All clears both groups.
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { colors, shadow } from '../../constants/ghostTheme';
import type { Audience } from '../../services/exploreFilter';
import type { ActivityType } from '../../types/route';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Props {
  query: string;
  /** The search bar was tapped: open the search screen. */
  onOpenSearch: () => void;
  onClearQuery: () => void;
  activity: ActivityType | null;
  audience: Audience | null;
  onActivity: (activity: ActivityType | null) => void;
  onAudience: (audience: Audience | null) => void;
}

export default function ExploreFilters({ query, onOpenSearch, onClearQuery, activity, audience, onActivity, onAudience }: Props) {
  return (
    <>
      <Pressable style={[s.search, shadow]} onPress={onOpenSearch} accessibilityRole="search">
        <Ionicons name="search" size={18} color={colors.text} />
        <Text style={[s.searchText, !query && { color: colors.muted }]} numberOfLines={1}>
          {query || 'Search routes'}
        </Text>
        {query.length > 0 && (
          <Pressable onPress={onClearQuery} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Chip
          label="All"
          on={activity === null && audience === null}
          onPress={() => {
            onActivity(null);
            onAudience(null);
          }}
        />
        <Chip label="Run" icon="walk" on={activity === 'run'} onPress={() => onActivity(activity === 'run' ? null : 'run')} />
        <Chip label="Ride" icon="bicycle" on={activity === 'bike'} onPress={() => onActivity(activity === 'bike' ? null : 'bike')} />
        <Chip label="Friends" icon="people-outline" on={audience === 'friends'} onPress={() => onAudience(audience === 'friends' ? null : 'friends')} />
        <Chip label="Public" icon="globe-outline" on={audience === 'public'} onPress={() => onAudience(audience === 'public' ? null : 'public')} />
        <Chip label="Mine" icon="person-outline" on={audience === 'mine'} onPress={() => onAudience(audience === 'mine' ? null : 'mine')} />
      </ScrollView>
    </>
  );
}

/** Toggleable filter chip under the search bar. Dark when selected. */
function Chip({ label, icon, on, onPress }: { label: string; icon?: IconName; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]}>
      {icon && <Ionicons name={icon} size={14} color={on ? colors.onPrimary : colors.text} />}
      <Text style={[s.chipText, on && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 26, paddingHorizontal: 18, height: 48 },
  searchText: { flex: 1, fontSize: 14, color: colors.text },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, ...shadow, shadowOpacity: 0.08 },
  chipOn: { backgroundColor: colors.text },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
});
