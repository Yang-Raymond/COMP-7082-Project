// Record screen. Before recording: GPS pill, Run/Ride toggle, a rounded map card with a locate button (re-centers and locks onto the user) and a
// full-width Start button. Start (once the shell confirms location is usable) runs a full-screen 3-2-1-GO countdown (Cancel until GO) and recording begins at GO. While recording
// or paused: GPS pill, a rounded map card with the user's path, a big timer, Distance / Pace / Elev. stats and
// Stop / Pause controls. Pausing remembers the spot and Resume stays disabled until the user is back within 5 m
// of it. If the GPS signal stays lost the recording ends and goes to the save screen with what was recorded
// (as does Stop). After finishing, shows the RecordDoneScreen summary for the draft, which offers challenging
// friends (name the run, pick friends and an expiry; the run is then saved, uploaded and sent), saving it locally
// (after naming the run) or discarding it (after confirming).
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GhostMap from '../components/GhostMap';
import LocationButton from '../components/LocationButton';
import { useAuthContext } from '../auth';
import RecordDoneScreen from './RecordDoneScreen';
import ActivityControls from '../components/activity/ActivityControls';
import CountdownView from '../components/activity/CountdownView';
import GpsPill from '../components/activity/GpsPill';
import LiveStats from '../components/activity/LiveStats';
import MapCard from '../components/activity/MapCard';
import StatusBanner from '../components/activity/StatusBanner';
import SegmentedTabs from '../components/SegmentedTabs';
import type { useCountdown } from '../hooks/useCountdown';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { useGpsSignal } from '../hooks/useGpsSignal';
import { useResumeGate } from '../hooks/useResumeGate';
import { RouteDraft, saveDraft, useRouteRecorder } from '../hooks/useRouteRecorder';
import { formatDistance } from '../services/distance';
import { formatClock, formatDistanceValue, formatPace } from '../services/format';
import { uploadPendingRoutes } from '../services/routeSync';
import { uploadRouteNow } from '../services/challengeRun';
import { sendChallenge } from '../services/challenges';
import { cleanError } from '../services/friends';
import { deleteRoute, updateRoute } from '../services/storage';
import { archiveRoute } from '../services/serverRoutes';
import type { ChallengeChoice, ChallengeExpiry } from './SendChallengeScreen';
import { colors } from '../constants/ghostTheme';
import type { GhostMapHandle } from '../types/map';
import type { RouteVisibility, SavedRoute } from '../types/route';
import { showNotice } from '../services/dialog';
import { distanceUnit, formatElevation, useUnits } from '../services/units';

const DAY_MS = 86_400_000;
// Time until a challenge closes. The server allows at most 7 days from its own clock, so a full week computed
// here could land a few ms past its limit (clock skew, request latency). The 1 week option stops a minute short.
const EXPIRY_MS: Record<Exclude<ChallengeExpiry, 'public'>, number> = {
  '24h': DAY_MS,
  '3d': 3 * DAY_MS,
  '1w': 7 * DAY_MS - 60_000,
};

/** Recorder state lives in AppShell so a run survives tab switches. */
interface Props {
  rec: ReturnType<typeof useRouteRecorder>;
  /** 3-2-1-GO countdown. Recording starts when it reaches GO. */
  countdown: ReturnType<typeof useCountdown>;
  draft: RouteDraft | null;
  onDraft: (d: RouteDraft | null) => void;
  onSaved: () => void;
  /** Called when Start is tapped. The shell checks location first, then starts `countdown`. */
  onStart: () => void;
}

/**
 * Pre-recording: GPS pill, Run/Ride toggle, map card with re-center button and a Start button. While recording: GPS pill, map card, timer, live
 * stats and Stop / Pause controls, with GPS-loss termination and a resume gate after a pause. Start asks the shell (onStart) to check location, then shows the
 * countdown. It is checked before the draft/recording branches so GO stays visible after the recorder has started.
 */
export default function RecordScreen({ rec, countdown, draft, onDraft, onSaved, onStart }: Props) {
  const { user } = useAuthContext();
  const { position, isLive, lastFixAt: providerFixAt, accuracyM: providerAccuracyM } = useCurrentPosition();
  const mapRef = useRef<GhostMapHandle>(null);
  const [following, setFollowing] = useState(false);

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
  useUnits();

  // The route already saved (and maybe uploaded) for the current draft by a challenge attempt. Kept so a retry
  // after a failed send reuses it instead of saving a duplicate, and so backing out can clean it up.
  const savedRef = useRef<SavedRoute | null>(null);
  const serverIdRef = useRef<string | null>(null);
  // The draft whose route is on the server. The send screen then locks its expiry. Holding
  // the draft itself means a new or cleared draft automatically reads as "not uploaded".
  const [uploadedDraft, setUploadedDraft] = useState<RouteDraft | null>(null);
  const routeUploaded = draft !== null && uploadedDraft === draft;

  // A new run, or a discarded/saved one, starts with no saved route
  useEffect(() => {
    savedRef.current = null;
    serverIdRef.current = null;
  }, [draft]);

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
      const earlier = savedRef.current;
      if (earlier) {
        // A challenge attempt already saved this run: don't save it twice. "Save without challenging" means local
        // only, so strip its upload fields and, if it already reached
        // the server, delete the server copy.
        const serverId = serverIdRef.current;
        await updateRoute(earlier.id, { name, upload: undefined, clientId: undefined, visibility: undefined });
        if (serverId) {
          await archiveRoute(serverId).catch(() => {});
          serverIdRef.current = null;
        }
      } else {
        await saveDraft(draft, name, { upload, ownerId: user?.id, visibility });
      }
    } finally {
      saving.current = false;
    }
    onDraft(null);
    onSaved();
    // Uploads in the background. If the server can't be reached now, the route stays pending and goes up later.
    if (upload) uploadPendingRoutes().catch(() => {});
  };

  /**
   * "Challenge your friends": saves the run (once per draft), uploads it right away, then sends the challenge. The
   * first attempt saves the draft with the chosen visibility (private for timed expiries, public for Public). A
   * retry reuses that saved route, applying a changed name or visibility while it's still local. With friends
   * chosen it calls sendChallenge (expiresAt omitted for Public). With none (Public only) it just posts the route.
   * On success it clears the draft and goes Home. On failure it throws an Error with a readable message so the send
   * screen can show it and let the user retry. The `saving` ref blocks double taps.
   */
  const challenge = async (name: string, { friendIds, expiry }: ChallengeChoice) => {
    if (!draft || saving.current) return;
    if (draft.points.length < 2) {
      const msg = "No GPS track was recorded, so this route can't be saved.";
      showNotice('Route not saved', msg);
      throw new Error(msg);
    }
    saving.current = true;
    try {
      const visibility: RouteVisibility = expiry === 'public' ? 'public' : 'private';
      let saved = savedRef.current;
      if (!saved) {
        saved = await saveDraft(draft, name, { upload: true, ownerId: user?.id, visibility });
        savedRef.current = saved;
      } else if (!serverIdRef.current) {
        // Not on the server yet, so a changed name or visibility can still be applied
        await updateRoute(saved.id, { name, visibility });
      }
      const serverId = await uploadRouteNow(saved.id);
      serverIdRef.current = serverId;
      setUploadedDraft(draft);
      if (friendIds.length > 0) {
        await sendChallenge({
          routeId: serverId,
          friendIds,
          ...(expiry === 'public' ? {} : { expiresAt: Date.now() + EXPIRY_MS[expiry] }),
        });
      }
      onDraft(null);
      onSaved();
    } catch (e) {
      throw new Error(cleanError(e));
    } finally {
      saving.current = false;
    }
  };

  /**
   * Discards the draft. If a challenge attempt already saved it, removes that local route too and, when it had
   * reached the server, archives it there.
   */
  const discard = async () => {
    const saved = savedRef.current;
    const serverId = serverIdRef.current;
    if (saved) {
      await deleteRoute(saved.id).catch(() => {});
      if (serverId) await archiveRoute(serverId).catch(() => {});
    }
    onDraft(null);
  };

  // Countdown (3, 2, 1, GO): first, because the recorder is already running during GO.
  if (countdown.count !== null) {
    return <CountdownView level={gpsLevel} count={countdown.count} onCancel={countdown.cancel} />;
  }

  if (draft) {
    return <RecordDoneScreen
      draft={draft}
      onSave={(name) => save(name)}
      onChallenge={challenge}
      expiryLocked={routeUploaded}
      onDiscard={discard}
    />;
  }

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
            corner={<LocationButton mapRef={mapRef} following={following} />}
          >
            <GhostMap
              ref={mapRef}
              center={center}
              showUser={gpsLevel !== 'lost'}
              path={rec.points.map((p) => ({ lat: p.lat, lng: p.lng }))}
              onFollowChange={setFollowing}
            />
          </MapCard>

          <LiveStats
            timer={formatClock(rec.elapsedMs)}
            stats={[
              { label: 'Distance', value: formatDistanceValue(rec.distanceMeters), unit: distanceUnit() },
              { label: 'Pace', value: formatPace(rec.elapsedMs, rec.distanceMeters), unit: `/ ${distanceUnit()}` },
              { label: 'Elev.',
                value: formatElevation(rec.elevationGainMeters).split(' ')[0],
                unit: distanceUnit() === 'mi' ? 'ft' : 'm', },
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

  return (
    <View style={s.root}> 
      <View style={s.content}>
        <View style={s.top}>
          <GpsPill level={gpsLevel} />
        </View>

        <SegmentedTabs
          segments={[
            { key: 'run', label: 'Run', icon: 'walk' },
            { key: 'bike', label: 'Ride', icon: 'bicycle' },
          ]}
          selected={rec.activity}
          onChange={rec.setActivity}
        />

        <MapCard corner={<LocationButton mapRef={mapRef} following={following} />}>
          <GhostMap ref={mapRef} center={center} showUser={isLive} path={[]} onFollowChange={setFollowing} />
        </MapCard>

        <Pressable
          style={s.start}
          onPress={onStart}
          accessibilityRole="button"
          accessibilityLabel="Start recording"
        >
          <Text style={s.startText}>Start</Text>
          <Ionicons name="play" size={20} color={colors.onPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1, paddingTop: 50, paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center' },
  start: { height: 56, borderRadius: 28, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  startText: { fontSize: 17, fontWeight: '700', color: colors.onPrimary },
});