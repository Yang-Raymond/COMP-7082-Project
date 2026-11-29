// Race screen: GPS pill and "Route · Run" on top, a rounded map card (route, ghost avatars, user's path) with
// ahead/behind, off-route and GPS-lost banners, a progress track (user vs every ghost), a big timer, three stats
// (Distance, Pace, To go) and Stop / Pause controls. The race starts automatically with a full-screen 3-2-1
// countdown once the user is within 5m of the starting point. Every whole km shows a 5 s ahead/behind banner. While racing, an
// off-route check and a GPS-signal check end the race if the user stays off the route or the signal is lost,
// and Stop ends it on demand. These discard the run and show the "Run terminated" result screen. Pausing
// remembers the spot and Resume stays disabled until the user is back within 5 m of it. Reaching the route's
// finish ends the race too, showing the "You beat <name>!" / "Nice try" result screen with
// both times and a snapshot of the user's path. A finished race on a route that is on the server is sent there
// silently in the background. The result's X calls onDone; Cancel before the start calls onExit; onRunSaved fires once the background send succeeds.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuthContext } from '../auth';
import ActivityControls from '../components/activity/ActivityControls';
import CountdownView from '../components/activity/CountdownView';
import GpsPill from '../components/activity/GpsPill';
import LiveStats from '../components/activity/LiveStats';
import MapCard from '../components/activity/MapCard';
import RaceProgressBar from '../components/activity/RaceProgressBar';
import StatusBanner from '../components/activity/StatusBanner';
import GhostMap from '../components/GhostMap';
import LocationButton from '../components/LocationButton';
import { colors } from '../constants/ghostTheme';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { useGhostRace } from '../hooks/useGhostRace';
import { useGhosts } from '../hooks/useGhosts';
import { useGpsSignal } from '../hooks/useGpsSignal';
import { useKmBanner } from '../hooks/useKmBanner';
import { useOffRoute, WARN_M } from '../hooks/useOffRoute';
import { useRaceFinish } from '../hooks/useRaceFinish';
import { COUNTDOWN_FROM, START_RADIUS_M, useRaceStart } from '../hooks/useRaceStart';
import { useResumeGate } from '../hooks/useResumeGate';
import { useRouteRecorder } from '../hooks/useRouteRecorder';
import { formatDistance } from '../services/distance';
import { formatClock, formatKm, formatMinSec, formatPace } from '../services/format';
import { submitRun } from '../services/leaderboard';
import type { GhostMapHandle } from '../types/map';
import { SavedRoute } from '../types/route';
import RaceResultScreen, { type RaceResult } from './RaceResultScreen';

/** Why a race was discarded without a result. */
type EndedKind = 'offRoute' | 'gpsLost' | 'stopped';

/** Snapshot of the user's run taken when the race ends. */
interface RunSnapshot {
  path: { lat: number; lng: number }[];
  distanceM: number;
  elevationGainM: number;
}

/** What the result screen shows: the outcome plus the snapshot of the run. */
interface RaceEnd {
  result: RaceResult;
  snapshot: RunSnapshot;
}

/** Copies the parts of a finished recorder draft the result screen needs. */
function snapshotOf(draft: ReturnType<ReturnType<typeof useRouteRecorder>['finish']>): RunSnapshot {
  return {
    path: draft.points.map((p) => ({ lat: p.lat, lng: p.lng })),
    distanceM: draft.distanceMeters,
    elevationGainM: draft.elevationGainMeters,
  };
}

interface Props {
  route: SavedRoute;
  rec: ReturnType<typeof useRouteRecorder>;
  /** Leave before the race has started (Cancel). */
  onExit: () => void;
  /** Leave from the result screen (X). */
  onDone: () => void;
  /** Called when a finished run has been saved on the server (so the caller can refresh its challenges). */
  onRunSaved?: () => void;
}

/**
 * Full-screen race view. Uses the shared recorder for the user's run. The ghost replays the saved
 * route on the recorder's active clock. The map stays mounted under the countdown so the camera can
 * snap to the user when the countdown begins and at GO. Before the race, the layout guides the user to the
 * start point. Within the start radius a full-screen 3-2-1 countdown runs automatically and then starts the
 * race. While racing, a banner over the map shows, by priority, GPS lost, off route or the per-km ahead/behind
 * comparison. Stop, off-route termination and GPS-loss termination all discard the run and show the "Run terminated"
 * result screen. Pause remembers the spot and Resume is disabled until the user is back there. GPS-loss and off-route checks only run while recording. Getting within the finish radius of the
 * route's last point after covering most of the route ends the race and shows the result screen. For a route on the server the run is also submitted silently.
 * Exits via onExit (before the start) or onDone (result screen).
 */
export default function RaceScreen({ route, rec, onExit, onDone, onRunSaved }: Props) {
  const { position, isLive, lastFixAt: providerFixAt, accuracyM: providerAccuracyM } = useCurrentPosition();
  const { user } = useAuthContext();
  const mapRef = useRef<GhostMapHandle>(null);

  const [outcome, setOutcome] = useState<RaceEnd | null>(null);
  const endedRef = useRef(false);
  const recording = rec.status !== 'idle';
  const racing = rec.status === 'recording';
  const last = rec.points[rec.points.length - 1];
  const center = last ? { lat: last.lat, lng: last.lng } : position;
  const { delta } = useGhostRace(route, rec.points);

  // The server's id for this route. Only routes that were uploaded or loaded from the server have one.
  const up = route.upload;
  const serverId = up?.state === 'done' ? up.serverId : null;

  // Every ghost in this race at the current time.
  const ghosts = useGhosts(route, serverId, rec.elapsedMs);
  const ghostName = route.ghostName && route.ghostName !== user?.username ? route.ghostName : 'your ghost';

  const start = useMemo(() => {
    const p = route.points[0];
    return p ? { lat: p.lat, lng: p.lng } : null;
  }, [route.points]);

  const [showGo, setShowGo] = useState(false);
  const goTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (goTimer.current) clearTimeout(goTimer.current);
    },
    []
  );

  // Called by the countdown at zero: starts the recorder, snaps the camera to the user, flashes GO.
  const startRace = useCallback(() => {
    rec.start();
    mapRef.current?.recenter();
    setShowGo(true);
    if (goTimer.current) clearTimeout(goTimer.current);
    goTimer.current = setTimeout(() => setShowGo(false), 1000);
  }, [rec]);

  const { distanceM, countdown } = useRaceStart({
    start,
    position,
    isLive,
    enabled: rec.status === 'idle' && start !== null && outcome === null,
    onGo: startRace,
  });

  // The user is standing at the start when the countdown begins, so bring the camera to them.
  useEffect(() => {
    if (countdown === COUNTDOWN_FROM) mapRef.current?.recenter();
  }, [countdown]);

  // Stops the recorder, discards the run, and flips to the "Run terminated" result screen. The recorder's draft
  // is kept only as a snapshot for the screen's map and stats. Run not saved.
  const endRun = useCallback(
    (kind: EndedKind) => {
      if (endedRef.current) return;
      endedRef.current = true;
      const draft = rec.finish();
      setOutcome({
        result: { kind: 'terminated', reason: kind },
        snapshot: snapshotOf(draft),
      });
    },
    [rec]
  );

  // Off-route check on the latest accepted fix. Paused/idle states are not checked.
  const userPoint = useMemo(() => (last ? { lat: last.lat, lng: last.lng } : null), [last]);
  const { offRouteM, level: offLevel, secondsLeft } = useOffRoute({
    route: route.points,
    userPoint,
    active: racing,
    onTerminate: useCallback(() => endRun('offRoute'), [endRun]),
  });

  // GPS signal: while racing it comes from the recorder's usable fixes. Lost for too long while racing ends the race.
  const { level: gpsLevel, lostSecondsLeft } = useGpsSignal({
    lastFixAt: racing ? rec.lastFixAt : providerFixAt,
    accuracyM: racing ? rec.lastAccuracyM : providerAccuracyM,
    active: racing && outcome === null,
    onLost: useCallback(() => endRun('gpsLost'), [endRun]),
  });

  // After a pause, Resume stays disabled until the user is back at the spot where they paused.
  const { canResume, distanceM: pauseDistanceM } = useResumeGate({ status: rec.status, position, isLive, lastPoint: userPoint });

  // Finish detection: stops the recorder, shows the won/lost result screen with the user's finish time and a
  // snapshot of the run, and sends the run to the server in the background (if the route is there). A failed
  // send is only logged. The result screen does not depend on it.
  const handleFinish = useCallback(
    (finishMs: number) => {
      if (endedRef.current) return;
      endedRef.current = true;
      const draft = rec.finish();
      setOutcome({
        result: { kind: finishMs < route.durationMs ? 'won' : 'lost', mineMs: finishMs, theirsMs: route.durationMs },
        snapshot: snapshotOf(draft),
      });

      if (!serverId || draft.points.length < 2) return;
      const durationMs = Math.round(Math.max(finishMs, draft.points[draft.points.length - 1].t));
      submitRun(serverId, {
        durationMs,
        startedAt: Date.now() - durationMs,
        points: draft.points.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t, ...(p.alt != null ? { alt: p.alt } : {}) })),
      })
        .then(() => onRunSaved?.())
        .catch((e) => console.warn("Couldn't submit the race result", e));
    },
    [rec, route.durationMs, serverId, onRunSaved]
  );
  useRaceFinish({
    route,
    userPoint: last,
    coveredM: rec.distanceMeters,
    active: racing,
    onFinish: handleFinish,
  });

  // Ahead/behind banner for 5 s each time the user passes a whole km.
  const kmBanner = useKmBanner({
    distanceM: rec.distanceMeters,
    deltaMs: delta ? delta.deltaMs : null,
    ghostName,
    active: racing,
  });

  // Progress track: the user's covered share of the route, and each ghost's share on the same clock.
  const meProgress = route.distanceMeters > 0 ? rec.distanceMeters / route.distanceMeters : 0;
  const mapGhosts = useMemo(
    () => ghosts.flatMap((g) => (g.position ? [{ id: g.id, name: g.name, position: g.position, highlight: g.highlight }] : [])),
    [ghosts],
  );
  const barGhosts = useMemo(
    () => ghosts.map((g) => ({ id: g.id, name: g.name, progress: g.progress, highlight: g.highlight })),
    [ghosts],
  );

  // Pre-race message: no points, waiting for GPS, or distance to the start.
  const gateMessage = (() => {
    if (!start) return 'This route has no points';
    if (!isLive || distanceM === null) return 'Waiting for GPS…';
    return `Head to the start · ${formatDistance(distanceM)} away (start within ${START_RADIUS_M} m)`;
  })();

  // Banner over the map by priority: GPS lost > off route > per-km comparison.
  let banner: ReactNode = null;
  if (racing && gpsLevel === 'lost') {
    banner = (
      <StatusBanner
        variant="alert"
        title="GPS signal lost"
        subtitle={`Reconnect in ${lostSecondsLeft}s or your run will be terminated`}
      />
    );
  } else if (racing && offLevel !== 'ok' && offRouteM !== null) {
    banner =
      offLevel === 'off' ? (
        <StatusBanner variant="alert" title="Get back on route" subtitle={`Your race ends in ${secondsLeft}s`} />
      ) : (
        <StatusBanner
          variant="alert"
          title="Veering off route"
          subtitle={`${Math.round(offRouteM)} m from the route (limit ${WARN_M} m)`}
        />
      );
  } else if (racing && kmBanner) {
    banner = <StatusBanner variant={kmBanner.variant} title={kmBanner.title} subtitle={kmBanner.subtitle} value={kmBanner.value} />;
  }

  // Header text on the right of the GPS pill, "Name · Activity type".
  const routeLabel = `${route.name} · ${route.activity === 'bike' ? 'Bike' : 'Run'}`;
  const targetLabel = `Target ${formatMinSec(route.durationMs)} · ${formatPace(route.durationMs, route.distanceMeters)} /km`;

  // Stop: ends the race at once and discards the run (nothing is submitted).
  const stop = () => endRun('stopped');

  // Pause while recording. Resume only if the user is back at the pause point.
  const togglePause = () => {
    if (rec.status === 'recording') rec.pause();
    else if (canResume) rec.resume();
  };

  // Race over: the result screen
  if (outcome !== null) {
    return (
      <RaceResultScreen
        result={outcome.result}
        opponentName={ghostName}
        opponentMs={route.durationMs}
        route={route}
        path={outcome.snapshot.path}
        distanceM={outcome.snapshot.distanceM}
        elevationGainM={outcome.snapshot.elevationGainM}
        onClose={onDone}
      />
    );
  }

  return (
    <View style={s.root}>
      <View style={s.content}>
        <View style={s.top}>
          <GpsPill level={gpsLevel} />
          <Text style={s.routeLabel} numberOfLines={1}>
            {routeLabel}
          </Text>
        </View>

        <MapCard banner={banner} corner={<LocationButton mapRef={mapRef} />}>
          <GhostMap
            ref={mapRef}
            center={center}
            showUser={isLive || recording}
            path={rec.points.map((p) => ({ lat: p.lat, lng: p.lng }))}
            ghostPath={route.points}
            initialBounds={route.points}
            ghosts={mapGhosts}
          />
        </MapCard>

        <RaceProgressBar me={meProgress} ghosts={barGhosts} />

        {recording ? (
          <LiveStats
            timer={formatClock(rec.elapsedMs)}
            stats={[
              { label: 'Distance', value: formatKm(rec.distanceMeters), unit: 'km' },
              { label: 'Pace', value: formatPace(rec.elapsedMs, rec.distanceMeters), unit: '/km' },
              { label: 'To go', value: formatKm(Math.max(0, route.distanceMeters - rec.distanceMeters)), unit: 'km' },
            ]}
          />
        ) : (
          <View style={s.gate}>
            <LiveStats timer={formatClock(0)} />
            <Text style={s.gateText}>{gateMessage}</Text>
          </View>
        )}

        {recording ? (
          <ActivityControls
            paused={rec.status === 'paused'}
            onStop={stop}
            onTogglePause={togglePause}
            resumeDisabled={!canResume}
            hint={
              rec.status === 'paused' && !canResume && pauseDistanceM !== null
                ? `Go back ${formatDistance(pauseDistanceM)} to where you paused`
                : undefined
            }
          />
        ) : (
          <Pressable style={s.cancel} onPress={onExit} accessibilityRole="button">
            <Text style={s.cancelText}>Cancel</Text>
          </Pressable>
        )}
      </View>

      {countdown !== null && (
        <View style={StyleSheet.absoluteFill}>
          <CountdownView
            level={gpsLevel}
            routeLabel={routeLabel}
            count={countdown}
            targetLabel={targetLabel}
            onCancel={onExit}
          />
        </View>
      )}

      {showGo && (
        <View style={[s.goWrap, { pointerEvents: 'none' } as object]}>
          <Text style={s.goText}>GO!</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1, paddingTop: 50, paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  routeLabel: { flex: 1, textAlign: 'right', fontSize: 14, color: colors.muted },
  gate: { alignItems: 'center', gap: 8 },
  gateText: { fontSize: 16, fontWeight: '600', color: colors.text, textAlign: 'center' },
  cancel: { height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 18, fontWeight: '700', color: colors.onPrimary },
  goWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  goText: { fontSize: 120, fontWeight: '800', color: colors.primary, textShadowColor: colors.bg, textShadowRadius: 12 },
});
