// Full-screen race result shown when a race ends: "You beat (name)!" (won), "Nice try" (lost, including an exact
// tie) or "Run terminated" (stopped, GPS lost or off route). It shows a close (X) button, a big title, for won/lost
// a margin chip ("by 0:09", teal for won, red for lost) next to "user vs theirs", a map card with the user's
// recorded path and start/end markers or, when the run was terminated before two points were recorded, the raced route framed on the map, and a stats list (Time, Avg Pace, Distance, Elev Gained). A terminated run
// shows blank placeholders for the user's own stats. Pure presentation: RaceScreen supplies the result and a
// snapshot of the run, and onClose is called when the user taps X.
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import MapCard from '../components/activity/MapCard';
import GhostMap from '../components/GhostMap';
import { colors } from '../constants/ghostTheme';
import { formatDistanceValue, formatMinSec, formatPace } from '../services/format';
import { distanceUnit } from '../services/units';
import type { LatLng } from '../types/map';
import type { SavedRoute } from '../types/route';

/** Why a race ended without a finish time. */
export type TerminatedReason = 'stopped' | 'gpsLost' | 'offRoute';

/** How the race ended: won or lost against the opponent with both times (ms), or terminated early. */
export type RaceResult =
  | { kind: 'won' | 'lost'; mineMs: number; theirsMs: number }
  | { kind: 'terminated'; reason: TerminatedReason };

/** Small muted line under the title of a terminated run. */
const REASON_TEXT: Record<TerminatedReason, string> = {
  stopped: 'You stopped the race',
  gpsLost: 'GPS signal lost',
  offRoute: 'You went off route',
};

/** Share of the window height taken by the map card, and its minimum height (px). */
const MAP_SHARE = 0.4;
const MAP_MIN_HEIGHT = 200;

interface Props {
  result: RaceResult;
  /** Name of the opponent (the route's fastest run). */
  opponentName: string;
  /** The opponent's finish time (ms). */
  opponentMs: number;
  /** The raced route; its distance gives the opponent's average pace. */
  route: SavedRoute;
  /** The user's recorded path. */
  path: LatLng[];
  distanceM: number;
  elevationGainM: number;
  onClose: () => void;
}

/** One stat: a small muted label over a bold value line (children may include smaller muted unit text). */
function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue}>{children}</Text>
    </View>
  );
}

/** A small muted unit such as "/km" inside a stat value. */
function Unit({ children }: { children: string }) {
  return <Text style={s.unit}>{children}</Text>;
}

/**
 * Renders the result screen. Title and chip come from `result`. The stats compare the user's numbers with the
 * opponent's (the opponent's pace is the route's duration over its distance). For a terminated run the user's
 * values are replaced by placeholders and the opponent's values stay.
 */
export default function RaceResultScreen({
  result,
  opponentName,
  opponentMs,
  route,
  path,
  distanceM,
  elevationGainM,
  onClose,
}: Props) {
  const { height: windowHeight } = useWindowDimensions();
  const terminated = result.kind === 'terminated';
  const title =
    result.kind === 'won' ? `You beat ${opponentName}!` : result.kind === 'lost' ? 'Nice try' : 'Run terminated';

  const theirsTime = formatMinSec(opponentMs);
  const theirsPace = formatPace(opponentMs, route.distanceMeters);
  const mineTime = terminated ? '-:--' : formatMinSec(result.mineMs);
  const minePace = terminated ? '--:--' : formatPace(result.mineMs, distanceM);
  const mineKm = terminated ? '-.--' : formatDistanceValue(distanceM);
  const mineElev = terminated ? '--' : String(Math.round(elevationGainM));

  const won = result.kind === 'won';

  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={s.content}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} style={s.close}>
          <Ionicons name="close" size={28} color={colors.text} />
        </Pressable>

        <Text style={s.title}>{title}</Text>

        {terminated ? (
          <Text style={s.reason}>{REASON_TEXT[result.reason]}</Text>
        ) : (
          <View style={s.marginRow}>
            <View style={[s.chip, { backgroundColor: won ? colors.teal : colors.behind }]}>
              <Text style={[s.chipText, { color: won ? colors.text : colors.onPrimary }]}>
                by {formatMinSec(Math.abs(result.mineMs - result.theirsMs))}
              </Text>
            </View>
            <Text style={s.vs}>
              {mineTime} vs {theirsTime}
            </Text>
          </View>
        )}

        <View style={{ height: Math.max(MAP_MIN_HEIGHT, windowHeight * MAP_SHARE) }}>
          <MapCard>
            {path.length >= 2 ? (
              <GhostMap path={path} showEndpoints fitPath interactive={false} showUser={false} />
            ) : (
              <GhostMap
                ghostPath={route.points}
                initialBounds={route.points}
                interactive={false}
                showUser={false}
              />
            )}
          </MapCard>
        </View>

        <View style={s.stats}>
          <Stat label="Time">
            {mineTime} vs {theirsTime}
          </Stat>
          <Stat label="Avg Pace">
            {minePace} <Unit>{`/${distanceUnit()}`}</Unit> vs {theirsPace} <Unit>{`/${distanceUnit()}`}</Unit>
          </Stat>
          <Stat label="Distance">
            {mineKm} <Unit>{distanceUnit()}</Unit>
          </Stat>
          <Stat label="Elev Gained">
            {mineElev} <Unit>m</Unit>
          </Stat>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: 50, paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  close: { alignSelf: 'flex-start', paddingVertical: 4 },
  title: { fontSize: 34, fontWeight: '800', color: colors.text },
  reason: { fontSize: 14, color: colors.muted },
  marginRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 14, fontWeight: '700' },
  vs: { fontSize: 14, color: colors.muted },
  stats: { gap: 14 },
  stat: { gap: 2 },
  statLabel: { fontSize: 13, color: colors.muted },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.text },
  unit: { fontSize: 13, fontWeight: '500', color: colors.muted },
});
