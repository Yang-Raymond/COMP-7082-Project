// Pill-shaped segmented control: a light track with one white "selected" pill, each segment showing a label with an optional icon and count.
// It can be disabled as a whole (dimmed, taps ignored).

import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../constants/ghostTheme';

export interface Segment<K extends string> {
  key: K;
  label: string;
  count?: number;
  /** Optional Ionicons glyph shown before the label. */
  icon?: keyof typeof Ionicons.glyphMap;
}

interface Props<K extends string> {
  segments: Segment<K>[];
  selected: K;
  onChange: (key: K) => void;
  disabled?: boolean;
}

/** Renders the segments in a row, each with an optional leading icon tinted by selection state. Tapping one calls onChange with its key, unless `disabled`. */
export default function SegmentedTabs<K extends string>({ segments, selected, onChange, disabled }: Props<K>) {
  return (
    <View style={[s.track, disabled && s.trackDisabled]} accessibilityRole="tablist">
      {segments.map((seg) => {
        const on = seg.key === selected;
        const text = seg.count == null ? seg.label : `${seg.label} · ${seg.count}`;
        return (
          <Pressable
            key={seg.key}
            style={[s.pill, on && s.pillOn]}
            onPress={() => onChange(seg.key)}
            disabled={disabled}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: !!disabled }}
          >
            {seg.icon ? <Ionicons name={seg.icon} size={16} color={on ? colors.text : colors.muted} /> : null}
            <Text style={[s.label, on && s.labelOn]} numberOfLines={1}>
              {text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: colors.track, borderRadius: 22, padding: 4, gap: 4 },
  trackDisabled: { opacity: 0.5 },
  pill: { flex: 1, height: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 },
  pillOn: { backgroundColor: '#fff' },
  label: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.muted },
  labelOn: { color: colors.text, fontWeight: '700' },
});
