// Bottom controls of the race and record screens: a Stop circle on the left and a Pause / Resume
// pill on the right. Resume can be disabled (with a hint line above) until the user is back at the pause point.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, shadow } from '../../constants/ghostTheme';

const STOP_SIZE = 64;

interface Props {
  /** Show "Resume" instead of "Pause". */
  paused: boolean;
  onStop: () => void;
  /** Called to pause, or to resume when `paused`. */
  onTogglePause: () => void;
  /** Disables the Resume pill (only meaningful while paused). */
  resumeDisabled?: boolean;
  /** Line shown above the controls, e.g. "Go back 12 m to where you paused". */
  hint?: string;
}

/** Stop (left) and Pause/Resume (right) buttons with an optional hint above them. */
export default function ActivityControls({ paused, onStop, onTogglePause, resumeDisabled = false, hint }: Props) {
  const disabled = paused && resumeDisabled;
  return (
    <View style={s.root}>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
      <View style={s.row}>
        <Pressable style={s.stop} onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop">
          <Ionicons name="stop" size={26} color={colors.onPrimary} />
        </Pressable>
        <Pressable
          style={[s.pause, shadow, disabled && s.pauseDisabled]}
          onPress={onTogglePause}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          accessibilityLabel={paused ? 'Resume' : 'Pause'}
        >
          <Ionicons name={paused ? 'play' : 'pause'} size={22} color={colors.text} />
          <Text style={s.pauseText}>{paused ? 'Resume' : 'Pause'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 10 },
  hint: { textAlign: 'center', fontSize: 14, fontWeight: '600', color: colors.behind },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  stop: { width: STOP_SIZE, height: STOP_SIZE, borderRadius: STOP_SIZE / 2, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  pause: { flex: 1, height: STOP_SIZE, borderRadius: STOP_SIZE / 2, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pauseDisabled: { opacity: 0.45 },
  pauseText: { fontSize: 20, fontWeight: '700', color: colors.text },
});
