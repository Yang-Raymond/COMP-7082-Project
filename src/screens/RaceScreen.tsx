// Race screen: GPS pill and "Route · Run" on top, a rounded map card (route, ghost avatars, user's path) with
// ahead/behind, off-route and GPS-lost banners, a progress track (user vs every ghost), a big timer, three stats
// (Distance, Pace, To go) and Stop / Pause controls. The race starts automatically with a full-screen 3-2-1
// countdown once the user is within 5m of the starting point. Every whole km shows a 5 s ahead/behind banner. While racing, an
// off-route check and a GPS-signal check end the race if the user stays
// off the route or the signal is lost, and Stop ends it on demand. All three discard the run and show a
// "Race ended" card. Pausing remembers the spot and Resume stays disabled until the user is back within 5 m
// of it. Reaching the route's finish ends the race too, showing a
// result card with both times and the winner. A finished race on a route that is on the server is sent there,
// and the card shows the user's rank on that route's leaderboard.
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
import { colors, shadow } from '../constants/ghostTheme';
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
import { cleanError } from '../services/friends';
import { RunResult, submitRun } from '../services/leaderboard';
import type { GhostMapHandle } from '../types/map';
import { SavedRoute } from '../types/route';
import LeaderboardScreen from './LeaderboardScreen';

/** Why a race was discarded without a result. */
type EndedKind = 'offRoute' | 'gpsLost' | 'stopped';

/** How a race ended: discarded, or reaching the finish with both times (ms). */
type RaceOutcome = { kind: EndedKind } | { kind: 'finished'; userMs: number; ghostMs: number };

/** Second line of the "Race ended" card for each discard reason. */
const ENDED_REASON: Record<EndedKind, string> = {
  offRoute: 'You went off route.',
  gpsLost: 'GPS signal lost.',
  stopped: 'You stopped the race.',
};

/** What happened when a finished race was sent to the server. */
type RankState =
  | { status: 'saving' }
  | { status: 'done'; run: RunResult }
  | { status: 'failed'; message: string }
  | { status: 'local' };

/** Formats a time margin as e.g. "12s" or "1m 5s". */
function formatMargin(ms: number): string {
  const seconds = Math.round(Math.abs(ms) / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

interface Props {
  route: SavedRoute;
  rec: ReturnType<typeof useRouteRecorder>;
  onExit: () => void;
}

/**
 * Full-screen race view. Uses the shared recorder for the user's run. The ghost replays the saved
 * route on the recorder's active clock. The map stays mounted under the countdown so the camera can
 * snap to the user when the countdown begins and at GO. Before the race, the layout guides the user to the
 * start point. Within the start radius a full-screen 3-2-1 countdown runs automatically and then starts the
 * race. While racing, a banner over the map shows, by priority, GPS lost, off route or the per-km ahead/behind
 * comparison. Stop, off-route termination and GPS-loss termination all discard the run and show a "Race ended" card. Pause remembers the spot and Resume is disabled until the user is
 * back there. GPS-loss and off-route checks only run while recording. Getting within the finish radius of the
 * route's last point after covering most of the route ends the race and shows a result card (winner, both
 * times, margin) and, for a route on the server, the user's rank. Exits via onExit.
 */
export default function RaceScreen({ route, rec, onExit }: Props) {
  const { position, isLive, lastFixAt: providerFixAt, accuracyM: providerAccuracyM } = useCurrentPosition();
  const { user } = useAuthContext();
  const mapRef = useRef<GhostMapHandle>(null);

  const [outcome, setOutcome] = useState<RaceOutcome | null>(null);
  const [rank, setRank] = useState<RankState | null>(null);
  const [showBoard, setShowBoard] = useState(false);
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

  // Stops the recorder, discards the run, and flips to the "Race ended" card. Run not saved.
  const endRun = useCallback(
    (kind: EndedKind) => {
      if (endedRef.current) return;
      endedRef.current = true;
      rec.finish();
      setOutcome({ kind });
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

  // Finish detection: stops the recorder, shows the result card with the user's finish time, and sends
  // the run to the server (if the route is there) to get the user's rank on its leaderboard.
  const handleFinish = useCallback(
    (finishMs: number) => {
      if (endedRef.current) return;
      endedRef.current = true;
      const draft = rec.finish();
      setOutcome({ kind: 'finished', userMs: finishMs, ghostMs: route.durationMs });

      if (!serverId || draft.points.length < 2) {
        setRank({ status: 'local' });
        return;
      }
      setRank({ status: 'saving' });
      const durationMs = Math.round(Math.max(finishMs, draft.points[draft.points.length - 1].t));
      submitRun(serverId, {
        durationMs,
        startedAt: Date.now() - durationMs,
        points: draft.points.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t, ...(p.alt != null ? { alt: p.alt } : {}) })),
      })
        .then((run) => setRank({ status: 'done', run }))
        .catch((e) => setRank({ status: 'failed', message: cleanError(e, "Couldn't save your result.") }));
    },
    [rec, route.durationMs, serverId]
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

  // Leaderboard open: show it instead of the race screen (all hooks are above, so this early return is safe)
  if (showBoard && serverId) {
    return <LeaderboardScreen routeId={serverId} routeName={route.name} onBack={() => setShowBoard(false)} />;
  }

  // Race over: the result / "Race ended" card.
  if (outcome !== null) {
    return (
      <View style={s.root}>
        <View style={s.endedWrap}>
          <View style={[s.endedCard, shadow]}>
            {outcome.kind !== 'finished' ? (
              <>
                <Text style={s.endedTitle}>Race ended</Text>
                <Text style={s.endedSub}>{ENDED_REASON[outcome.kind]}</Text>
              </>
            ) : (
              <>
                <Text style={s.endedTitle}>{outcome.userMs < outcome.ghostMs ? 'You won!' : 'Ghost won'}</Text>
                <Text style={s.endedSub}>Your time: {formatClock(outcome.userMs)}</Text>
                <Text style={s.endedSub}>Ghost time: {formatClock(outcome.ghostMs)}</Text>
                <Text style={s.endedSub}>
                  {outcome.userMs < outcome.ghostMs ? 'You won' : 'Ghost won'} by{' '}
                  {formatMargin(outcome.userMs - outcome.ghostMs)}
                </Text>
                {rank?.status === 'saving' && <Text style={s.endedSub}>Saving your result…</Text>}
                {rank?.status === 'done' && (
                  <Text style={s.endedSub}>
                    You&apos;re #{rank.run.rank} of {rank.run.totalRunners} on this route
                    {rank.run.isPersonalBest ? ' · personal best' : ''}
                  </Text>
                )}
                {rank?.status === 'failed' && <Text style={s.endedSub}>{rank.message}</Text>}
                {rank?.status === 'local' && (
                  <Text style={s.endedSub}>Only routes shared with Save & Challenge have a leaderboard.</Text>
                )}
              </>
            )}
            {serverId && outcome.kind === 'finished' && rank?.status !== 'saving' && (
              <Pressable style={[s.endedBtn, s.boardBtn]} onPress={() => setShowBoard(true)}>
                <Text style={[s.endedBtnText, { color: colors.primary }]}>Leaderboard</Text>
              </Pressable>
            )}
            <Pressable style={s.endedBtn} onPress={onExit}>
              <Text style={s.endedBtnText}>Back</Text>
            </Pressable>
          </View>
        </View>
      </View>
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
  endedWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 24 },
  endedCard: { width: '100%', maxWidth: 360, backgroundColor: colors.bg, borderRadius: 28, padding: 24, alignItems: 'center', gap: 8 },
  endedTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  endedSub: { fontSize: 16, color: colors.text, marginBottom: 12 },
  endedBtn: { alignSelf: 'stretch', height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  boardBtn: { backgroundColor: colors.lavender },
  endedBtnText: { color: colors.onPrimary, fontSize: 24, fontWeight: '700' },
  goWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  goText: { fontSize: 120, fontWeight: '800', color: colors.primary, textShadowColor: colors.bg, textShadowRadius: 12 },
});
