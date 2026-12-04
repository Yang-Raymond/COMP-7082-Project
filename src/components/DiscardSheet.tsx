// "Discard this run?" bottom sheet: a card sliding up over a dimmed backdrop with a red "Discard run" button and an
// outline "Keep it" button. Tapping the backdrop counts as Keep it.
import React from 'react';
import { Modal, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../constants/ghostTheme';

interface Props {
  visible: boolean;
  /** Dismiss without discarding. */
  onKeep: () => void;
  /** Confirm: drop the run. */
  onDiscard: () => void;
}

/** Confirmation sheet for throwing away a finished run */
export default function DiscardSheet({ visible, onKeep, onDiscard }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onKeep}>
      <Pressable style={s.backdrop} onPress={onKeep} accessibilityRole="button" accessibilityLabel="Keep it">
        <Pressable style={[s.sheet, { paddingBottom: insets.bottom + 20 }]} onPress={() => {}}>
          <Text style={s.title}>Discard this run?</Text>
          <Text style={s.body}>This run will be deleted and can&apos;t be undone.</Text>
          <Pressable style={s.discard} onPress={onDiscard} accessibilityRole="button">
            <Text style={s.discardText}>Discard run</Text>
          </Pressable>
          <Pressable style={s.keep} onPress={onKeep} accessibilityRole="button">
            <Text style={s.keepText}>Keep it</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 24, paddingHorizontal: 20, gap: 12 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  body: { fontSize: 15, color: colors.muted, marginBottom: 8 },
  discard: { height: 54, borderRadius: 27, backgroundColor: colors.behind, alignItems: 'center', justifyContent: 'center' },
  discardText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
  keep: { height: 54, borderRadius: 27, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  keepText: { color: colors.primary, fontSize: 17, fontWeight: '700' },
});
