// "Name your run" box: a centered card over a dimmed backdrop with a name field and a Save button. Tapping the
// backdrop dismisses it. An empty name falls back to the current date and time. Used by the record summary screen. It can start prefilled with a remembered name.
import React, { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { colors } from '../constants/ghostTheme';
import { formatRouteDateName } from '../services/format';

type InputRef = ComponentRef<typeof TextInput>;

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Called once with the trimmed name, or a date-based default when the field is empty. */
  onSave: (name: string) => void;
  /** Name the field starts with each time the box opens. */
  initialName?: string;
}

/**
 * Modal asking for a run name. The form is mounted only while the modal is visible, so the input starts with `initialName`
 * (empty by default) and Save is enabled again every time it opens.
 */
export default function NameRunModal({ visible, onClose, onSave, initialName }: Props) {
  // Focused once the box has appeared, so the keyboard doesn't push the card up while it is still fading in
  const inputRef = useRef<InputRef>(null);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => inputRef.current?.focus()}
    >
      {visible && <NameForm onClose={onClose} onSave={onSave} initialName={initialName} inputRef={inputRef} />}
    </Modal>
  );
}

/** The card itself. Save is disabled after the first press so a double tap can't save the run twice. */
function NameForm({ onClose, onSave, initialName, inputRef }: Omit<Props, 'visible'> & { inputRef: RefObject<InputRef | null> }) {
  const [name, setName] = useState(initialName ?? '');
  const [submitted, setSubmitted] = useState(false);

  const submit = () => {
    if (submitted) return;
    setSubmitted(true);
    onSave(name.trim() || formatRouteDateName(Date.now()));
  };

  return (
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
        <Pressable style={s.card} onPress={() => {}}>
          <Text style={s.title}>Name your run</Text>
          <TextInput
            ref={inputRef}
            style={s.input}
            placeholder="Enter name"
            placeholderTextColor={colors.muted}
            value={name}
            onChangeText={setName}
            maxLength={100} // the server's limit for route names
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          <Pressable
            style={[s.save, submitted && s.saveDisabled]}
            onPress={submit}
            disabled={submitted}
            accessibilityRole="button"
            accessibilityState={{ disabled: submitted }}
          >
            <Text style={s.saveText}>Save</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.surface, borderRadius: 20, padding: 20, gap: 14 },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.text, backgroundColor: colors.fieldBg },
  save: { height: 52, borderRadius: 26, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.5 },
  saveText: { color: colors.onPrimary, fontSize: 17, fontWeight: '700' },
});
