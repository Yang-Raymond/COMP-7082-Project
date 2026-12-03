// "<name> challenged you": the people who recently raced one of your routes, newest first, as cards.
// The newest card starts open; tapping a card opens or closes it. Same look as ChallengeCard.
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, shadow } from '../constants/ghostTheme';
import { formatKm, formatMinSec } from '../services/format';
import { distanceUnit } from '../services/units';
import type { RecentChallenge } from '../services/recentChallenges';
import Avatar from './Avatar';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const MAX = 3;

/** "2h ago", "5m ago", "3d ago" */
function timeAgo(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

interface Props {
  items: RecentChallenge[];
  /** "0.6 km away" for a challenge, or null when there is no live location. */
  awayOf: (c: RecentChallenge) => string | null;
  /** Start button: race that route. */
  onStart: (c: RecentChallenge) => void;
  onBoard: (c: RecentChallenge) => void;
}

export default function RecentChallenges({ items, awayOf, onStart, onBoard }: Props) {
  // undefined = nothing chosen yet, so the newest card is open; null = all closed
  const [openId, setOpenId] = useState<number | null | undefined>(undefined);
  if (items.length === 0) return null;
  const open = openId === undefined ? items[0].runId : openId;

  return (
    <View style={{ gap: 12 }}>
      {items.slice(0, MAX).map((c) => {
        const isOpen = c.runId === open;
        const activity = c.activity === 'bike' ? 'Bike' : 'Run';
        const away = awayOf(c);
        const sub = [activity, away ? `${away} away` : null, timeAgo(c.startedAt)].filter(Boolean).join(' · ');
        return (
          <Pressable key={c.runId} style={[s.card, isOpen && s.cardOn]} onPress={() => setOpenId(isOpen ? null : c.runId)}>
            <View style={s.head}>
              <Avatar name={c.username} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={s.title} numberOfLines={1}>{c.username} challenged you</Text>
                <Text style={s.sub} numberOfLines={1}>{sub}</Text>
              </View>
              {isOpen ? (
                <Ionicons name={c.activity === 'bike' ? 'bicycle' : 'walk'} size={20} color={colors.primary} />
              ) : (
                <Text style={s.time}>{formatMinSec(c.durationMs)}</Text>
              )}
            </View>

            {isOpen && (
              <>
                <View style={s.stats}>
                  <View style={s.stat}>
                    <Text style={s.statLabel}>Distance</Text>
                    <Text style={s.statValue}>
                      {formatKm(c.distanceMeters)}
                      <Text style={s.statUnit}> {distanceUnit()}</Text>
                    </Text>
                  </View>
                  <View style={s.stat}>
                    <Text style={s.statLabel}>Time to beat</Text>
                    <Text style={s.statValue}>
                      {formatMinSec(c.durationMs)}
                      <Text style={s.statUnit}> min</Text>
                    </Text>
                  </View>
                </View>
                <Pressable style={({ pressed }) => [s.start, pressed && { opacity: 0.8 }]} onPress={() => onStart(c)}>
                  <Text style={s.startText}>Start</Text>
                </Pressable>
                <View style={s.links}>
                  <Pressable onPress={() => onBoard(c)} hitSlop={8}>
                    <Text style={s.link}>Leaderboard</Text>
                  </Pressable>
                </View>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 18, padding: 14, backgroundColor: '#fff', gap: 12, borderWidth: 1, borderColor: colors.border },
  cardOn: { ...shadow, shadowOpacity: 0.1, borderColor: '#fff' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 14, fontWeight: '700', color: colors.text },
  sub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  time: { fontFamily: MONO, fontSize: 16, fontWeight: '700', color: colors.text },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.fieldBg, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 },
  statLabel: { fontSize: 11, color: colors.muted },
  statValue: { fontFamily: MONO, fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 2 },
  statUnit: { fontSize: 12, fontWeight: '600', color: colors.muted },
  start: { height: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  startText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 24 },
  link: { fontSize: 12, fontWeight: '700', color: colors.primary },
});