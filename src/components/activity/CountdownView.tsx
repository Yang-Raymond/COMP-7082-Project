// Full-screen 3-2-1-GO countdown shared by the Record and Race screens: GPS pill (and an optional "Route · Run"
// label) on top, a large ring with the 3 / 2 / 1 number or "GO!", an optional target line, and a Cancel button
// (hidden at GO, when the activity has already started). The ring is a thin base circle with a coloured arc that
// sweeps once around over the whole countdown: red at 3, orange at 2 and 1, green at GO.
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors } from '../../constants/ghostTheme';
import { COUNTDOWN_FROM } from '../../hooks/useCountdown';
import type { GpsLevel } from '../../hooks/useGpsSignal';
import GpsPill from './GpsPill';

const RING = 240;
const STROKE = 10;
const RADIUS = (RING - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  level: GpsLevel;
  /** Header text on the right, "name · activity type". Omitted on the Record screen. */
  routeLabel?: string;
  /** The step to show: 3, 2 or 1, or 0 for GO. */
  count: number;
  /** Line under the ring, e.g. "target time · pace". Omitted on the Record screen. */
  targetLabel?: string;
  onCancel: () => void;
}

/** Arc colour for a step: red at 3, orange at 2 and 1, green at GO. */
function arcColor(count: number): string {
  if (count === 0) return colors.ahead;
  if (count === COUNTDOWN_FROM) return colors.behind;
  return colors.warning;
}

/**
 * The countdown screen. The caller owns the ticking (useCountdown); this only draws it. The arc animation
 * starts when this view mounts and runs linearly for the full countdown, so the caller must mount it when
 * the countdown starts and unmount it when it ends or is cancelled to keep the sweep in sync with the numbers.
 */
export default function CountdownView({ level, routeLabel, count, targetLabel, onCancel }: Props) {
  const isGo = count === 0;
  const [progress] = useState(() => new Animated.Value(0));

  // Sweep the arc from empty to a full circle over the whole countdown.
  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: COUNTDOWN_FROM * 1000,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [progress]);

  const dashOffset = progress.interpolate({ inputRange: [0, 1], outputRange: [CIRCUMFERENCE, 0] });

  return (
    <View style={s.root}>
      <View style={s.top}>
        <GpsPill level={level} />
        {routeLabel ? (
          <Text style={s.route} numberOfLines={1}>
            {routeLabel}
          </Text>
        ) : null}
      </View>
      <View style={s.center}>
        <View style={s.ring}>
          <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
            <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} stroke={colors.text} strokeWidth={2} fill="none" />
            <AnimatedCircle
              cx={RING / 2}
              cy={RING / 2}
              r={RADIUS}
              stroke={arcColor(count)}
              strokeWidth={STROKE}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              rotation={-90}
              origin={`${RING / 2}, ${RING / 2}`}
            />
          </Svg>
          <Text style={[s.count, isGo && s.go]} accessibilityLiveRegion="polite">
            {isGo ? 'GO!' : count}
          </Text>
        </View>
        {targetLabel ? <Text style={s.target}>{targetLabel}</Text> : null}
      </View>

      <Pressable
        style={[s.cancel, isGo && s.hidden]}
        onPress={onCancel}
        disabled={isGo}
        accessibilityRole="button"
        accessibilityElementsHidden={isGo}
        importantForAccessibility={isGo ? 'no-hide-descendants' : 'auto'}
      >
        <Text style={s.cancelText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 50, paddingHorizontal: 16, paddingBottom: 24 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  route: { flex: 1, textAlign: 'right', fontSize: 14, color: colors.muted },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 120, fontWeight: '800', color: colors.primary },
  go: { fontSize: 72 },
  target: { fontSize: 16, color: colors.muted },
  cancel: { height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  cancelText: { fontSize: 18, fontWeight: '700', color: colors.onPrimary },
});
