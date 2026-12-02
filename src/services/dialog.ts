// Small wrappers over the native Alert so screens can ask for confirmation or show a notice with one call.
import { Alert } from 'react-native';

/** Shows a Cancel / confirm dialog. Runs onConfirm only if the user taps the destructive confirm button. */
export function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void): void {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

/** Shows a simple one-button message dialog. */
export function showNotice(title: string, message: string): void {
  Alert.alert(title, message);
}
