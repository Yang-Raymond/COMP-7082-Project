// Post-recording summary ("Nice Work!"): a route preview map with start/end markers, a 2x2 stats grid (Time,
// Distance, Avg Pace, Elev. Gained) and three actions: "Challenge your friends" (name box, then the full-screen
// SendChallengeScreen), "Save without challenging" (name box, then saves locally) and "Discard activity" (opens a
// confirmation sheet).
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DiscardSheet from '../components/DiscardSheet';
import GhostMap from '../components/GhostMap';
import NameRunModal from '../components/NameRunModal';
import { colors } from '../constants/ghostTheme';
import { RouteDraft } from '../hooks/useRouteRecorder';
import { maxElevation } from '../services/elevation';
import { formatClock, formatDistanceValue, formatPace } from '../services/format';
import { topSpeed } from '../services/speed';
import SendChallengeScreen, { ChallengeChoice } from './SendChallengeScreen';
import { distanceUnit, formatElevation, useUnits } from '../services/units';

/** Height (px) of the route preview map. */
const MAP_HEIGHT = 180;

interface Props {
  draft: RouteDraft;
  /** Save the run locally under this name. */
  onSave: (name: string) => void;
  /** Save the run under this name, upload it and send the challenge. Rejects with a readable Error on failure. */
  onChallenge: (name: string, choice: ChallengeChoice) => Promise<void>;
  /** True once the route is already on the server (a send failed after uploading), so its expiry is fixed. */
  expiryLocked?: boolean;
  /** Drop the draft and return to the idle Record screen. */
  onDiscard: () => void;
}

/**
 * Shows the finished draft. Local state tracks which overlay is open (the name box or the discard sheet), whether
 * the name box is for saving or for challenging, and which step is showing: the summary or the full-screen send
 * screen. The chosen name is remembered so closing the send screen and challenging again prefills it.
 * Discarding only happens after the user confirms in the sheet.
 */
export default function RecordDoneScreen({ draft, onSave, onChallenge, expiryLocked, onDiscard }: Props) {
  const insets = useSafeAreaInsets();
  const [nameOpen, setNameOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [step, setStep] = useState<'summary' | 'send'>('summary');
  const [nameIntent, setNameIntent] = useState<'save' | 'challenge'>('save');
  const [runName, setRunName] = useState<string | null>(null);

  const lastPoint = draft.points[draft.points.length - 1];
  const maxElev = maxElevation(draft.points);
  const top = topSpeed(draft.points, draft.activity);
  const unit = distanceUnit();
  const isMiles = unit === 'mi';


const stats = [
  { label: 'Time', value: formatClock(draft.durationMs), unit: '' },
  { label: 'Distance', value: formatDistanceValue(draft.distanceMeters), unit: distanceUnit() },
  { label: 'Avg Pace', value: formatPace(draft.durationMs, draft.distanceMeters), unit: `/ ${distanceUnit()}` },
  { label: 'Top Speed',
      value: top === null ? '--' : (top * (isMiles ? 2.23694 : 3.6)).toFixed(1),
      unit: isMiles ? 'mph' : 'km/h', },
  { label: 'Elev. Gained',
      value: formatElevation(draft.elevationGainMeters).split(' ')[0],
      unit: isMiles ? 'ft' : 'm', },
  { label: 'Max Elev.',
      value: maxElev === null ? '--' : formatElevation(maxElev).split(' ')[0],
      unit: isMiles ? 'ft' : 'm', },
];

  if (step === 'send' && runName !== null) {
    return (
      <SendChallengeScreen
        draft={draft}
        name={runName}
        expiryLocked={expiryLocked}
        onClose={() => setStep('summary')}
        onSend={(choice) => onChallenge(runName, choice)}
      />
    );
  }

  return (
    <View style={s.root}>
      <ScrollView
        contentContainerStyle={[s.content, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.inner}>
          <Text style={s.title}>Nice Work!</Text>
          <Text style={s.sub}>Now challenge your friends to beat your time.</Text>
          <View style={s.map}>
            {lastPoint && (
              <GhostMap
                center={lastPoint}
                path={draft.points}
                showEndpoints
                fitPath
                interactive={false}
                showUser={false}
              />
            )}
          </View>

          <View style={s.grid}>
            {stats.map((st) => (
              <View key={st.label} style={s.stat}>
                <Text style={s.statLabel}>{st.label}</Text>
                <Text style={s.statValue}>
                  {st.value}
                  {st.unit ? <Text style={s.statUnit}> {st.unit}</Text> : null}
                </Text>
              </View>
            ))}
          </View>

          <View style={s.spacer} />

          <Pressable
            style={s.primary}
            onPress={() => {
              setNameIntent('challenge');
              setNameOpen(true);
            }}
            accessibilityRole="button"
          >
            <Ionicons name="flash" size={20} color={colors.onPrimary} />
            <Text style={s.primaryText}>Challenge your friends</Text>
          </Pressable>
          <Pressable
            style={s.outline}
            onPress={() => {
              setNameIntent('save');
              setNameOpen(true);
            }}
            accessibilityRole="button"
          >
            <Text style={s.outlineText}>Save without challenging</Text>
          </Pressable>
          <Pressable style={s.discard} onPress={() => setDiscardOpen(true)} accessibilityRole="button">
            <Text style={s.discardText}>Discard activity</Text>
          </Pressable>
        </View>
      </ScrollView>

      <NameRunModal
        visible={nameOpen}
        onClose={() => setNameOpen(false)}
        initialName={runName ?? ''}
        onSave={(name) => {
          setNameOpen(false);
          setRunName(name);
          if (nameIntent === 'challenge') setStep('send');
          else onSave(name);
        }}
      />
      <DiscardSheet visible={discardOpen} onKeep={() => setDiscardOpen(false)} onDiscard={onDiscard} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, paddingHorizontal: 20 },
  inner: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center' },
  title: { fontSize: 44, fontWeight: '800', color: colors.text },
  sub: { fontSize: 16, color: colors.muted, marginTop: 4, marginBottom: 20 },
  map: { height: MAP_HEIGHT, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.track },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 20, marginTop: 24 },
  stat: { width: '50%', gap: 2 },
  statLabel: { fontSize: 13, color: colors.muted },
  statValue: { fontSize: 28, fontWeight: '800', color: colors.text },
  statUnit: { fontSize: 15, fontWeight: '600', color: colors.muted },
  spacer: { flex: 1, minHeight: 24 },
  primary: { height: 56, borderRadius: 28, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  outline: { height: 56, borderRadius: 28, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  outlineText: { color: colors.primary, fontSize: 17, fontWeight: '700' },
  discard: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  discardText: { color: colors.behind, fontSize: 16, fontWeight: '700' },
});
