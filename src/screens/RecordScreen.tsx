// Record screen. Before recording: a full-screen map with the Start button and Run/Bike toggle. While recording
// or paused: GPS pill, a rounded map card with the user's path, a big timer, Distance / Pace / Elev. stats and
// Stop / Pause controls. Pausing remembers the spot and Resume stays disabled until the user is back within 5 m
// of it. If the GPS signal stays lost the recording ends and goes to the save screen with what was recorded
// (as does Stop). After finishing, shows the RecordDoneScreen for the draft.
import React, { useRef } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GhostMap from '../components/GhostMap';
import StartButton from '../components/StartButton';
import LocationButton from '../components/LocationButton';
import { useAuthContext } from '../auth';
import RecordDoneScreen from './RecordDoneScreen';
import ActivityControls from '../components/activity/ActivityControls';
import GpsPill from '../components/activity/GpsPill';
import LiveStats from '../components/activity/LiveStats';
import MapCard from '../components/activity/MapCard';
import StatusBanner from '../components/activity/StatusBanner';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { useGpsSignal } from '../hooks/useGpsSignal';
import { useResumeGate } from '../hooks/useResumeGate';
import { RouteDraft, saveDraft, useRouteRecorder } from '../hooks/useRouteRecorder';
import { formatDistance } from '../services/distance';
import { formatClock, formatKm, formatPace } from '../services/format';
import { uploadPendingRoutes } from '../services/routeSync';
import { colors, shadow } from '../constants/ghostTheme';
import type { GhostMapHandle } from '../types/map';
import type { RouteVisibility } from '../types/route';
import { showNotice } from '../services/dialog';

/** Recorder state lives in AppShell so a run survives tab switches. */
interface Props {
  rec: ReturnType<typeof useRouteRecorder>;
  draft: RouteDraft | null;
  onDraft: (d: RouteDraft | null) => void;
  onSaved: () => void;
}

/**
 * Pre-recording: map plus Start button and Run/Bike toggle. While recording: GPS pill, map card, timer, live
 * stats and Stop / Pause controls, with GPS-loss termination and a resume gate after a pause.
 */
export default function RecordScreen({ rec, draft, onDraft, onSaved }: Props) {
  const { requireAuth, user } = useAuthContext();
  const { position, isLive, lastFixAt: providerFixAt, accuracyM: providerAccuracyM } = useCurrentPosition();
  const mapRef = useRef<GhostMapHandle>(null);

  const recording = rec.status !== 'idle';
  const last = rec.points[rec.points.length - 1];
  const center = last ? { lat: last.lat, lng: last.lng } : position;

  const racing = rec.status === 'recording';

  // Stop, and GPS-loss termination, both end the recording and open the save screen with what was recorded.
  const finish = () => onDraft(rec.finish());

  // GPS signal: from the recorder's usable fixes while recording, otherwise from the app-wide location watch.
  const { level: gpsLevel, lostSecondsLeft } = useGpsSignal({
    lastFixAt: racing ? rec.lastFixAt : providerFixAt,
    accuracyM: racing ? rec.lastAccuracyM : providerAccuracyM,
    active: racing,
    onLost: finish,
  });

  // After a pause, Resume stays disabled until the user is back at the spot where they paused.
  const { canResume, distanceM: pauseDistanceM } = useResumeGate({ status: rec.status, position, isLive, lastPoint: center && last ? { lat: last.lat, lng: last.lng } : null });
  const togglePause = () => {
    if (rec.status === 'recording') rec.pause();
    else if (canResume) rec.resume();
  };

  const saving = useRef(false);

  // "Save only" keeps the route on this phone. "Save & Challenge" also uploads it so others can race it.
  // `visibility` only matters for uploaded routes: 'public' = everyone with the app, 'private' = you and your friends.
  const save = async (name: string, upload = false, visibility: RouteVisibility = 'private') => {
    // A second tap while the first save is still writing would save (and upload) the run twice
    if (!draft || saving.current) return;
        if (draft.points.length < 2) {
      showNotice(
        'Route not saved',
        "No GPS track was recorded, so this route can't be saved. Move around outdoors with a clear GPS signal and try again."
      );
      return;
    }
    saving.current = true;
    console.log('[save]', { upload, ownerId: user?.id, visibility });
    try {
      await saveDraft(draft, name, { upload, ownerId: user?.id, visibility });
    } finally {
      saving.current = false;
    }
    onDraft(null);
    onSaved();
    // Uploads in the background. If the server can't be reached now, the route stays pending and goes up later.
    if (upload) uploadPendingRoutes().catch(() => {});
  };

  if (draft) {
    return <RecordDoneScreen
      draft={draft}
      onSave={(name) => save(name)}
      onSaveAndChallenge={(name, visibility) =>
        requireAuth('Sign in to challenge your friends.', () => save(name, true, visibility ?? 'private'))
      }
      onDiscard={() => onDraft(null)}
    />;
  }

  // Recording or paused: the shared activity layout.
  if (recording) {
    return (
      <View style={s.root}>
        <View style={s.content}>
          <View style={s.top}>
            <GpsPill level={gpsLevel} />
          </View>

          <MapCard
            banner={
              racing && gpsLevel === 'lost' ? (
                <StatusBanner
                  variant="alert"
                  title="GPS signal lost"
                  subtitle={`Reconnect in ${lostSecondsLeft}s or your run will be terminated`}
                />
              ) : null
            }
            corner={<LocationButton mapRef={mapRef} />}
          >
            <GhostMap
              ref={mapRef}
              center={center}
              showUser
              path={rec.points.map((p) => ({ lat: p.lat, lng: p.lng }))}
            />
          </MapCard>

          <LiveStats
            timer={formatClock(rec.elapsedMs)}
            stats={[
              { label: 'Distance', value: formatKm(rec.distanceMeters), unit: 'km' },
              { label: 'Pace', value: formatPace(rec.elapsedMs, rec.distanceMeters), unit: '/km' },
              { label: 'Elev.', value: String(Math.round(rec.elevationGainMeters)), unit: 'm' },
            ]}
          />

            <ActivityControls
            paused={rec.status === 'paused'}
            onStop={finish}
            onTogglePause={togglePause}
            resumeDisabled={!canResume}
            hint={
              rec.status === 'paused' && !canResume && pauseDistanceM !== null
                ? `Go back ${formatDistance(pauseDistanceM)} to where you paused`
                : undefined
            }
          />
        </View>
      </View>
    );
  }

  // Idle: full-screen map with the Start button and Run/Bike toggle.
  return (
    <View style={s.root}>
      <View style={StyleSheet.absoluteFill}>
        <GhostMap ref={mapRef} center={center} showUser={isLive} path={[]} />
      </View>

      <View style={[s.dock, { pointerEvents: 'box-none' } as object]}>
        <View style={[s.locateRow, { pointerEvents: 'box-none' } as object]}>
          <LocationButton mapRef={mapRef} />
        </View>
        <View style={[s.panel, shadow]}>
          <StartButton onPress={rec.start} />
          <View style={s.modes}>
            <Mode label="Run" icon="walk" active={rec.activity === 'run'} onPress={() => rec.setActivity('run')} />
            <Mode label="Bike" icon="bicycle" active={rec.activity === 'bike'} onPress={() => rec.setActivity('bike')} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** Run/Bike activity toggle button. */
function Mode({ label, icon, active, onPress }: { label: string; icon: 'walk' | 'bicycle'; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[s.mode, active && s.modeOn]} onPress={onPress}>
      <Ionicons name={icon} size={16} color={colors.primary} />
      <Text style={s.modeText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  locateRow: { width: '100%', maxWidth: 460, alignItems: 'flex-end', paddingHorizontal: 16, marginBottom: 16 },
  panel: { width: '100%', maxWidth: 460, backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 76, paddingBottom: 16, alignItems: 'center' },
  modes: { flexDirection: 'row', backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 24, padding: 4, gap: 4 },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 20 },
  modeOn: { backgroundColor: colors.lavender },
  modeText: { fontSize: 14, fontWeight: '600', color: colors.text },
  content: { flex: 1, paddingTop: 50, paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center' },
});