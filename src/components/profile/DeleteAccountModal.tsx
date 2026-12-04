// The "Delete account?" dialog on the profile. Deletes the account on the server, clears what this phone kept
// for it, then signs out.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { signOut } from '../../auth';
import { colors } from '../../constants/ghostTheme';
import { deleteAccount } from '../../services/account';
import { getPinnedIds, savePinnedIds } from '../../services/pins';
import { removeProfileDetails } from '../../services/profileDetails';
import { forgetProfilePhoto } from '../../services/profilePhoto';
import { clearLastLocation, deleteRoutesForUser } from '../../services/storage';

interface Props {
  visible: boolean;
  /** The account to delete: the signed-in one. */
  userId: number;
  onClose: () => void;
}

export default function DeleteAccountModal({ visible, userId, onClose }: Props) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Closing clears the error, so the dialog never opens showing the last attempt's
  const close = () => {
    setError(null);
    onClose();
  };

  const removeAccount = async () => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount();

      // The server has deleted the account. Clear this account's cached profile and route data too.
      const removedRouteIds = await deleteRoutesForUser(userId).catch(() => [] as string[]);
      await Promise.allSettled([
        removeProfileDetails(userId),
        forgetProfilePhoto(userId), // the account is gone, so the server has nothing left to take down
        clearLastLocation(),
      ]);
      if (removedRouteIds.length) {
        const currentPins = await getPinnedIds().catch(() => [] as string[]);
        await savePinnedIds(currentPins.filter((id) => !removedRouteIds.includes(id))).catch(() => {});
      }

      onClose();
      await signOut();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete your account. Try again.");
    }
    setDeleting(false);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!deleting) close();
      }}
    >
      <View style={s.backdrop}>
        <View style={s.card} accessibilityRole="alert">
          <Text style={s.title}>Delete account?</Text>
          <Text style={s.message}>
            This is permanent. Your account, uploaded routes, race results, and friend connections will be deleted. Account-linked routes saved on this device will also be removed.
          </Text>
          {error && <Text style={s.error}>{error}</Text>}
          <View style={s.actions}>
            <Pressable style={[s.action, s.cancelButton]} onPress={close} disabled={deleting} accessibilityRole="button">
              <Text style={s.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[s.action, s.confirmButton, deleting && { opacity: 0.6 }]}
              onPress={removeAccount}
              disabled={deleting}
              accessibilityRole="button"
            >
              <Text style={s.confirmText}>{deleting ? 'Deleting…' : 'Delete'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: colors.bg, borderRadius: 18, padding: 22, gap: 14 },
  title: { color: colors.primary, fontSize: 20, fontWeight: '800' },
  message: { color: colors.text, fontSize: 15, lineHeight: 22 },
  error: { color: colors.behind, fontSize: 13 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  action: { minWidth: 96, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  cancelButton: { backgroundColor: colors.fieldBg, borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  confirmButton: { backgroundColor: colors.behind },
  confirmText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
