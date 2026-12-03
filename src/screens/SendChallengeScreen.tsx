// "Send challenge" screen shown after naming a run: a card with the route sketch, name, distance and time, an
// "Expires in" choice (24 h / 3 days / 1 week / Public), a searchable 3-column grid of friends to pick (with Select all)
// and a pinned send button. The screen only collects the choice; the parent saves, uploads and sends it via `onSend`.
// If `onSend` rejects the error is shown above the button and the screen stays open so the user can retry.
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '../components/Avatar';
import RouteSketch from '../components/RouteSketch';
import SegmentedTabs from '../components/SegmentedTabs';
import { colors, shadow } from '../constants/ghostTheme';
import type { RouteDraft } from '../hooks/useRouteRecorder';
import { formatDistanceValue, formatMinSec } from '../services/format';
import { distanceUnit } from '../services/units';
import { cleanError, getFriends, type Friend } from '../services/friends';

/** How long the challenge stays open, or 'public' for a public route with no expiry. */
export type ChallengeExpiry = '24h' | '3d' | '1w' | 'public';

export interface ChallengeChoice {
  /** Friendship ids (Friend.id) of the chosen recipients. */
  friendIds: string[];
  expiry: ChallengeExpiry;
}

/** The server accepts at most this many recipients per challenge (MAX_RECIPIENTS in server/src/challenges.ts). */
const MAX_RECIPIENTS = 50;
const COLUMNS = 3;
const AVATAR_SIZE = 64;

const EXPIRY_SEGMENTS: { key: ChallengeExpiry; label: string }[] = [
  { key: '24h', label: '24 h' },
  { key: '3d', label: '3 days' },
  { key: '1w', label: '1 week' },
  { key: 'public', label: 'Public' },
];

interface Props {
  draft: RouteDraft;
  /** The run's name, shown on the route card. */
  name: string;
  /** Back to the summary screen (the ✕ button). */
  onClose: () => void;
  /** Saves, uploads and sends. Rejects with a readable Error on failure. */
  onSend: (choice: ChallengeChoice) => Promise<void>;
  /** True once the route is on the server: its visibility is fixed, so the expiry can no longer change. */
  expiryLocked?: boolean;
}

/**
 * Loads the user's friends, lets them pick recipients and an expiry, and calls `onSend`. Selections persist
 * while the search filter changes. Under Public with nobody picked the button posts the route publicly.
 */
export default function SendChallengeScreen({ draft, name, onClose, onSend, expiryLocked }: Props) {
  const insets = useSafeAreaInsets();
  const [expiry, setExpiry] = useState<ChallengeExpiry>('3d');
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  /** Retry handler: clears the error and loads the friend list again. */
  const retry = () => {
    setLoadError(null);
    setFriends(null);
    setReloads((n) => n + 1);
  };

  // Loads the friends on mount (and on each Retry).  A late reply after unmounting is ignored
  useEffect(() => {
    let cancelled = false;
    getFriends()
      .then((list) => !cancelled && setFriends(list))
      .catch((e) => !cancelled && setLoadError(cleanError(e)));
    return () => {
      cancelled = true;
    };
  }, [reloads]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!friends) return [];
    if (!q) return friends;
    return friends.filter((f) => f.name.toLowerCase().includes(q) || f.username.toLowerCase().includes(q));
  }, [friends, query]);

  // "Select all" picks the first MAX_RECIPIENTS friends; it becomes "Deselect all" once that set is selected
  const allIds = useMemo(() => (friends ?? []).slice(0, MAX_RECIPIENTS).map((f) => f.id), [friends]);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));

  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(allIds));

  /** Toggles one friend. A new friend is ignored once MAX_RECIPIENTS are selected. */
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_RECIPIENTS) next.add(id);
      return next;
    });

  const count = selected.size;
  const postPublicly = expiry === 'public' && count === 0;
  const canSend = !sending && (count > 0 || postPublicly);
  const label = postPublicly ? 'Post publicly' : `Send to ${count} ${count === 1 ? 'friend' : 'friends'}`;

  /** Sends the current choice. On failure keeps the screen open and shows the error for a retry. */
  const send = async () => {
    if (!canSend) return;
    setSending(true);
    setSendError(null);
    try {
      await onSend({ friendIds: [...selected], expiry });
    } catch (e) {
      setSendError(cleanError(e));
    } finally {
      setSending(false);
    }
  };

  const header = (
    <View style={s.headerWrap}>
      <View style={s.headerRow}>
        <Pressable
          onPress={onClose}
          disabled={sending}
          hitSlop={10}
          style={[s.close, sending && { opacity: 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel="Close"
          accessibilityState={{ disabled: sending }}
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <Text style={s.title}>Send challenge</Text>
        <View style={s.close} />
      </View>

      <View style={s.card}>
        <RouteSketch points={draft.points} />
        <View style={s.cardText}>
          <Text style={s.cardName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={s.cardMeta}>
            {formatDistanceValue(draft.distanceMeters)} {distanceUnit()} · your time {formatMinSec(draft.durationMs)}
          </Text>
        </View>
      </View>

      <Text style={s.label}>Expires in</Text>
      <SegmentedTabs segments={EXPIRY_SEGMENTS} selected={expiry} onChange={setExpiry} disabled={expiryLocked || sending} />

      <View style={s.friendsRow}>
        <Text style={s.label}>Friends</Text>
        {allIds.length > 0 && (
          <Pressable onPress={toggleAll} hitSlop={8} accessibilityRole="button">
            <Text style={s.link}>{allSelected ? 'Deselect all' : 'Select all'}</Text>
          </Pressable>
        )}
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={s.searchInput}
          placeholder="Search friends"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
    </View>
  );

  let empty: React.ReactNode = null;
  if (loadError) {
    empty = (
      <View style={s.emptyBox}>
        <Text style={s.errorText}>{loadError}</Text>
        <Pressable onPress={retry} accessibilityRole="button">
          <Text style={s.link}>Retry</Text>
        </Pressable>
      </View>
    );
  } else if (!friends) {
    empty = (
      <View style={s.emptyBox}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  } else if (friends.length === 0) {
    empty = (
      <View style={s.emptyBox}>
        <Text style={s.emptyText}>No friends yet. Add friends from the Friends tab.</Text>
      </View>
    );
  } else if (visible.length === 0) {
    empty = (
      <View style={s.emptyBox}>
        <Text style={s.emptyText}>No friends match your search.</Text>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <FlatList
        data={visible}
        keyExtractor={(f) => f.id}
        numColumns={COLUMNS}
        ListHeaderComponent={header}
        ListEmptyComponent={empty ?? undefined}
        contentContainerStyle={[s.listContent, { paddingTop: insets.top + 8 }]}
        columnWrapperStyle={s.column}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const checked = selected.has(item.id);
          return (
            <Pressable
              style={s.cell}
              onPress={() => toggle(item.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={item.name || item.username}
            >
              <View>
                <Avatar name={item.name || item.username} username={item.username} size={AVATAR_SIZE} />
                {checked && (
                  <View style={s.check}>
                    <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
                  </View>
                )}
              </View>
              <Text style={s.friendName} numberOfLines={1}>
                {item.name || item.username}
              </Text>
            </Pressable>
          );
        }}
      />

      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        {sendError && <Text style={s.sendError}>{sendError}</Text>}
        <Pressable
          style={[s.send, !canSend && s.sendDisabled]}
          onPress={send}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
        >
          {sending ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <>
              <Ionicons name="send" size={18} color={colors.onPrimary} />
              <Text style={s.sendText}>{label}</Text>
            </>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  listContent: { paddingHorizontal: 20, paddingBottom: 16, width: '100%', maxWidth: 480, alignSelf: 'center' },
  headerWrap: { gap: 12, marginBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surface, borderRadius: 16, padding: 14, ...shadow },
  cardText: { flex: 1, gap: 2 },
  cardName: { fontSize: 17, fontWeight: '800', color: colors.text },
  cardMeta: { fontSize: 13, color: colors.muted },
  label: { fontSize: 15, fontWeight: '700', color: colors.text },
  friendsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  link: { fontSize: 15, fontWeight: '700', color: colors.primary },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.fieldBg, borderRadius: 14, paddingHorizontal: 12 },
  searchInput: { flex: 1, height: 44, fontSize: 16, color: colors.text },
  column: { marginBottom: 14 },
  cell: { flex: 1 / COLUMNS, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  friendName: { fontSize: 13, fontWeight: '600', color: colors.text, maxWidth: '100%' },
  check: { position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  emptyText: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  errorText: { fontSize: 14, color: colors.behind, textAlign: 'center' },
  footer: { paddingHorizontal: 20, paddingTop: 10, gap: 8, width: '100%', maxWidth: 480, alignSelf: 'center' },
  sendError: { fontSize: 14, color: colors.behind, textAlign: 'center' },
  send: { height: 56, borderRadius: 28, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sendDisabled: { opacity: 0.5 },
  sendText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
});
