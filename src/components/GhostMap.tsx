// Native (iOS/Android) map built on the Mapbox Maps SDK via @rnmapbox/maps.
// Draws the route path (optionally with start/end markers), the route being raced, tappable route pins, a searched place pin, the user's location dot and the ghost markers (one avatar per ghost),
// and either follows the user or fits the camera to the whole route.
// Follow lock: while locked the camera tracks `center` on every GPS update (like Google Maps). `ref.recenter()` locks,
// `ref.fitTo()` or a pan gesture unlocks, and pinch-zoom/rotate keep the lock (anchored on the centered user).
// The lock state is reported through `onFollowChange`.
// Requires a EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN.
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, Pressable, type LayoutChangeEvent } from 'react-native';
import Mapbox from '@rnmapbox/maps';
import type { Feature, LineString } from 'geojson';
import { colors } from '../constants/ghostTheme';
import { haversineDistance } from '../services/distance';
import { smoothPath } from '../services/smoothPath';
import PlacePin from './PlacePin';
import RoutePin from './RoutePin';
import GhostMarker from './GhostMarker';
import type { GhostMapProps, LatLng } from '../types/map';

const MAPBOX_ACCESS_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN;

if (MAPBOX_ACCESS_TOKEN) {
  Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);
} else {
  console.warn('EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN is not set — map tiles will not load.');
}

const FOLLOW_ZOOM = 16;
const FIT_PADDING = 24;
const FIT_PADDING_LARGE = 60;
/** A pan that moves the camera more than this many screen points unlocks the follow lock. */
const PAN_UNLOCK_PX = 10;
/** Ground meters per screen point at the equator for zoom 0. */
const METERS_PER_POINT_ZOOM0 = 78271.517;

/** Ground meters covered by one screen point at the given latitude (degrees) and zoom level. */
function metersPerPoint(lat: number, zoom: number): number {
  return (METERS_PER_POINT_ZOOM0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/** Bounding box of a path as Mapbox [lng, lat] corners (north-east and south-west). */
function pathExtent(path: LatLng[]) {
  const lats = path.map((p) => p.lat);
  const lngs = path.map((p) => p.lng);
  return {
    ne: [Math.max(...lngs), Math.max(...lats)],
    sw: [Math.min(...lngs), Math.min(...lats)],
  };
}

/**
 * Renders the Mapbox map. Coordinates are converted to Mapbox's
 * [longitude, latitude] order. When `fitPath` is set and the path has at least
 * two points, the camera is bounded to the path's extent. Otherwise it centers
 * on `center`. With no center yet, the camera is left at Mapbox's default view
 * and no user dot is drawn. The first center is applied instantly via
 * `defaultSettings`. While the follow lock is on, the camera eases to every new `center`. The lock starts on for
 * interactive maps not opened fitted to a route, is set by `ref.recenter()`, and is removed by `ref.fitTo()` or by
 * panning the map (pinch-zoom and rotate keep it). `onFollowChange` reports the lock state. Each entry in `pins` is drawn as a tappable teardrop whose
 * tip sits on its coordinate. Tapping a pin calls `onPinPress` with the pin's id.
 * `placePin` (a searched place) is drawn as a non-pressable location pin, anchored at its bottom-centre on the coordinate. It is rendered after the route pins, but Mapbox stacks markers in the order they are added, so route pins added later may draw over it.
 * `ghostPath` (the route being raced) is drawn as a wide accent line beneath `path`, and
 * each entry in `ghosts` as a GhostMarker (the runner's avatar, ringed when highlighted). With `showEndpoints` and a path of at least two points, a hollow ring marks the
 * start and a filled dot the end. When `initialBounds` has at least two points the camera
 * opens fitted to them (via `defaultSettings`) instead of on `center`.
 */
export default function GhostMap({
  center,
  path,
  ghostPath,
  ghosts,
  initialBounds,
  showUser = true,
  showEndpoints = false,
  fitPath = false,
  pathColor = colors.blue,
  interactive = true,
  pins,
  placePin,
  onPinPress,
  onFollowChange,
  ref,
}: GhostMapProps) {
  const cameraRef = useRef<Mapbox.Camera>(null);

  // Follow lock: true while the camera tracks `center`. Starts on only for interactive maps not opened fitted to a route.
  const [following, setFollowing] = useState(interactive && !initialBounds?.length && !fitPath);
  // Refs mirror the values the native gesture callback reads, so it never sees stale state.
  const followingRef = useRef(following);
  const centerRef = useRef(center);
  // Zoom every follow move targets: FOLLOW_ZOOM after recenter, or the user's zoom after a pinch.
  const followZoomRef = useRef(FOLLOW_ZOOM);
  // Camera center ([lng, lat]) when the current user gesture started. Null while no gesture is active.
  const gestureStartRef = useRef<number[] | null>(null);
  // Latest zoom seen during the current user gesture. Becomes the follow zoom when the gesture ends.
  const gestureZoomRef = useRef(FOLLOW_ZOOM);
  // Map size in points, used to anchor pinch/rotate on the centered user while locked.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    followingRef.current = following;
    onFollowChange?.(following);
  }, [following, onFollowChange]);

  /** Eases the camera to `target` at the current follow zoom. */
  const followTo = useCallback((target: LatLng) => {
    cameraRef.current?.setCamera({
      centerCoordinate: [target.lng, target.lat],
      zoomLevel: followZoomRef.current,
      animationMode: 'easeTo',
      animationDuration: 1000,
    });
  }, []);

  // Follow each new center while locked, except mid-gesture.
  useEffect(() => {
    centerRef.current = center;
    if (following && center && gestureStartRef.current === null) followTo(center);
  }, [following, center, followTo]);

  /**
   * Handles camera changes reported by the native observer. Only user gestures (`isUserInteraction`)
   * are considered: the first event of a gesture records the starting camera center, and the zoom of
   * every event is remembered in `gestureZoomRef`. While locked, a gesture whose camera center travels
   * more than PAN_UNLOCK_PX from where it began is a pan and removes the lock. A pinch or rotate keeps
   * the camera on the user (anchored focal point), so it stays locked. The gesture's end is handled by
   * `onMapSteady`, because no camera-change event may fire once the camera stops moving.
   */
  const onCameraChanged = useCallback(
    (e: { nativeEvent: { properties: { center: number[]; zoom: number; isUserInteraction: boolean } } }) => {
      const { center: cam, zoom, isUserInteraction } = e.nativeEvent.properties;
      if (!isUserInteraction) return;
      gestureZoomRef.current = zoom;
      const start = gestureStartRef.current;
      if (start === null) {
        gestureStartRef.current = cam;
      } else if (followingRef.current) {
        const moved = haversineDistance({ lat: start[1], lng: start[0] }, { lat: cam[1], lng: cam[0] });
        if (moved > PAN_UNLOCK_PX * metersPerPoint(start[1], zoom)) {
          followingRef.current = false;
          setFollowing(false);
        }
      }
    },
    [],
  );

  /**
   * Called when the map has settled (no gesture or animation for the observer's quiet period). If a
   * user gesture was in progress, it has ended: keep the user's zoom for later follow moves and, if
   * still locked, catch up to the latest center (follow moves are skipped mid-gesture).
   */
  const onMapSteady = useCallback(
    (e: { nativeEvent: { reason: 'steady' | 'timeout' } }) => {
      if (e.nativeEvent.reason !== 'steady' || gestureStartRef.current === null) return;
      gestureStartRef.current = null;
      followZoomRef.current = gestureZoomRef.current;
      if (followingRef.current && centerRef.current) followTo(centerRef.current);
    },
    [followTo],
  );

  useImperativeHandle(
    ref,
    () => ({
      // Snaps the camera onto the user at the default zoom and locks onto them.
      recenter: () => {
        const c = centerRef.current;
        if (!c) return;
        followZoomRef.current = FOLLOW_ZOOM;
        cameraRef.current?.setCamera({
          centerCoordinate: [c.lng, c.lat],
          zoomLevel: FOLLOW_ZOOM,
          animationMode: 'easeTo',
          animationDuration: 600,
        });
        followingRef.current = true;
        setFollowing(true);
      },
      // Animates the camera so the whole path is visible and stops following.
      fitTo: (points) => {
        if (points.length < 2) return;
        const { ne, sw } = pathExtent(points);
        followingRef.current = false;
        setFollowing(false);
        cameraRef.current?.fitBounds(ne, sw, FIT_PADDING_LARGE, 600);
      },
    }),
    [],
  );

  // While locked, anchor pinch/rotate/double-tap on the screen center, where the followed user sits.
  // Unlocked, pinchPanEnabled is set back to true explicitly: native keeps the last value when the key is
  // missing, and omitting focalPoint clears it.
  const gestureSettings = useMemo(
    () =>
      following && size
        ? { focalPoint: { x: size.width / 2, y: size.height / 2 }, pinchPanEnabled: false }
        : { pinchPanEnabled: true },
    [following, size],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
  };

  const hasPath = !!path && path.length > 1;
  const hasGhostPath = !!ghostPath && ghostPath.length > 1;

  // GeoJSON line for the route. Memoized so the native source only updates when the path changes.
  const pathShape = useMemo<Feature<LineString> | null>(() => {
    if (!hasPath) return null;
    return {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: smoothPath(path!).map((p) => [p.lng, p.lat]) },
    };
  }, [hasPath, path]);

  // GeoJSON line for the route being raced.
  const ghostPathShape = useMemo<Feature<LineString> | null>(() => {
    if (!hasGhostPath) return null;
    return {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: smoothPath(ghostPath!).map((p) => [p.lng, p.lat]) },
    };
  }, [hasGhostPath, ghostPath]);

  // Initial camera fit for `initialBounds`, applied once on mount through `defaultSettings`.
  const initialFit = useMemo(() => {
    if (!initialBounds || initialBounds.length < 2) return undefined;
    return {
      ...pathExtent(initialBounds),
      paddingTop: FIT_PADDING_LARGE,
      paddingBottom: FIT_PADDING_LARGE,
      paddingLeft: FIT_PADDING_LARGE,
      paddingRight: FIT_PADDING_LARGE,
    };
  }, [initialBounds]);

  // Bounding box of the path, used when the camera should show the whole route.
  const bounds = useMemo(() => {
    if (!fitPath || !hasPath) return undefined;
    return {
      ...pathExtent(path!),
      paddingTop: FIT_PADDING,
      paddingBottom: FIT_PADDING,
      paddingLeft: FIT_PADDING,
      paddingRight: FIT_PADDING,
    };
  }, [fitPath, hasPath, path]);

  return (
    <View style={styles.map} onLayout={onLayout}>
      <Mapbox.MapView
        style={styles.map}
        styleURL={Mapbox.StyleURL.Street}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        rotateEnabled={interactive}
        pitchEnabled={false}
        scaleBarEnabled={false}
        gestureSettings={gestureSettings}
      >
        {interactive && <Mapbox.CameraGestureObserver onCameraChanged={onCameraChanged} onMapSteady={onMapSteady} />}

        {initialFit ? (
          <Mapbox.Camera ref={cameraRef} defaultSettings={{ bounds: initialFit }} />
        ) : bounds ? (
          <Mapbox.Camera bounds={bounds} animationDuration={0} />
        ) : center ? (
          <Mapbox.Camera
            ref={cameraRef}
            defaultSettings={{ centerCoordinate: [center.lng, center.lat], zoomLevel: FOLLOW_ZOOM }}
            zoomLevel={FOLLOW_ZOOM}
            animationMode="easeTo"
            animationDuration={1000}
          />
        ) : (
          <Mapbox.Camera ref={cameraRef} />
        )}

        {ghostPathShape && (
          <Mapbox.ShapeSource id="race-route" shape={ghostPathShape}>
            <Mapbox.LineLayer
              id="race-route-line"
              style={{ lineColor: colors.accent, lineWidth: 8, lineOpacity: 0.5, lineCap: 'round', lineJoin: 'round' }}
            />
          </Mapbox.ShapeSource>
        )}

        {pathShape && (
          <Mapbox.ShapeSource id="ghost-path" shape={pathShape}>
            <Mapbox.LineLayer
              id="ghost-path-line"
              style={{ lineColor: pathColor, lineWidth: 4, lineCap: 'round', lineJoin: 'round' }}
            />
          </Mapbox.ShapeSource>
        )}

        {showEndpoints && hasPath && (
          <>
            <Mapbox.MarkerView coordinate={[path![0].lng, path![0].lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
              <View style={styles.startRing} />
            </Mapbox.MarkerView>
            <Mapbox.MarkerView
              coordinate={[path![path!.length - 1].lng, path![path!.length - 1].lat]}
              anchor={{ x: 0.5, y: 0.5 }}
              allowOverlap
            >
              <View style={styles.endDot} />
            </Mapbox.MarkerView>
          </>
        )}

        {ghosts?.map((g) => (
          <Mapbox.MarkerView
            key={g.id}
            coordinate={[g.position.lng, g.position.lat]}
            anchor={{ x: 0.5, y: 0.5 }}
            allowOverlap
          >
            <GhostMarker name={g.name} highlight={g.highlight} />
          </Mapbox.MarkerView>
        ))}

        {pins?.map((pin) => (
          <Mapbox.MarkerView
            key={pin.id}
            coordinate={[pin.coordinate.lng, pin.coordinate.lat]}
            anchor={{ x: 0.5, y: 1 }}
            allowOverlap
          >
            <Pressable onPress={() => onPinPress?.(pin.id)} accessibilityLabel="Select route">
              <RoutePin name={pin.name} photo={pin.photo} />
            </Pressable>
          </Mapbox.MarkerView>
        ))}

        {placePin && (
          <Mapbox.MarkerView coordinate={[placePin.lng, placePin.lat]} anchor={{ x: 0.5, y: 1 }} allowOverlap>
            <PlacePin />
          </Mapbox.MarkerView>
        )}

        {showUser && center && (
          <Mapbox.MarkerView coordinate={[center.lng, center.lat]} anchor={{ x: 0.5, y: 0.5 }} allowOverlap>
            <View style={styles.userDot} />
          </Mapbox.MarkerView>
        )}
      </Mapbox.MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', height: '100%' },
  startRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.bg,
    borderWidth: 4,
    borderColor: colors.primary,
  },
  endDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.bg,
  },
  userDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.blue,
    borderWidth: 3,
    borderColor: colors.bg,
  },
});
