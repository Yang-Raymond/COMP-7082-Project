// Second step of "Sign up with Google" for a brand-new user: pick a username, then the account is created on the
// server and the user is signed in.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../constants/ghostTheme';
import { completeGoogleSignUp, friendlyAuthError } from './auth';
import AuthField from './AuthField';
import { A } from './authTheme';
import LegalScreen, { type LegalDocument } from './LegalScreen';
import UsernameBadge from './UsernameBadge';
import { useUsernameAvailability } from './useUsernameAvailability';

interface Props {
  /** Google ID token from the first step. The server re-verifies it when creating the account. */
  idToken: string;
  /** Back to the sign-in screen without creating an account. */
  onBack: () => void;
  /** Called once the account exists and the user is signed in. */
  onSuccess?: () => void;
}

/** Username form with a live availability badge. Submitting creates the Google account and signs in. */
export default function GoogleUsernameScreen({ idToken, onBack, onSuccess }: Props) {
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legalDocument, setLegalDocument] = useState<LegalDocument | null>(null);
  const nameState = useUsernameAvailability(username, true);

  if (legalDocument) return <LegalScreen document={legalDocument} onBack={() => setLegalDocument(null)} />;

  /** Validates the username locally, then asks the server to create the account. */
  const submit = async () => {
    const name = username.trim();
    if (!name) {
      setError('Choose a username.');
      return;
    }
    if (nameState === 'taken') {
      setError('That username is taken.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await completeGoogleSignUp(idToken, name);
      onSuccess?.();
    } catch (e) {
      setError(friendlyAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[s.content, { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 20) }]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable style={s.back} onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={22} color={A.ink} />
        </Pressable>

        <Text style={s.title}>Choose a username</Text>
        <Text style={s.body}>This is how other racers will see you. 3-20 letters, numbers, _ or .</Text>

        <AuthField
          label="Username"
          placeholder="ghostrunner"
          maxLength={20}
          value={username}
          onChangeText={setUsername}
          editable={!busy}
          onSubmitEditing={submit}
          right={<UsernameBadge state={nameState} />}
        />

        {error && <Text style={s.error}>{error}</Text>}

        <Text style={s.terms}>
          By creating an account you agree to the{' '}
          <Text style={s.termsLink} accessibilityRole="link" onPress={() => setLegalDocument('terms')}>Terms</Text> and{' '}
          <Text style={s.termsLink} accessibilityRole="link" onPress={() => setLegalDocument('privacy')}>Privacy Policy</Text>.
        </Text>

        <Pressable
          style={({ pressed }) => [s.primary, (pressed || busy) && { opacity: 0.8 }]}
          onPress={submit}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Create account"
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Create account</Text>}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, gap: 16 },
  back: { alignSelf: 'flex-start', paddingVertical: 4, marginBottom: 12 },
  title: { fontSize: 34, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, color: A.ink },
  body: { fontSize: 13, lineHeight: 18, color: A.muted },
  terms: { fontSize: 11, lineHeight: 16, color: A.muted, textAlign: 'center' },
  termsLink: { color: A.ink, textDecorationLine: 'underline' },
  error: { color: A.red, fontSize: 14 },
  primary: { height: 52, borderRadius: 26, backgroundColor: A.maroon, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
