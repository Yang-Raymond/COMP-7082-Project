// Native Google sign-in (iOS/Android) using @react-native-google-signin/google-signin. Opens Google's account picker and
// returns the Google ID token, which auth.ts sends to the server (POST /auth/google). The web build uses google.web.ts.
// .env: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (also the server's audience) and EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
import { GoogleSignin } from '@react-native-google-signin/google-signin';

let configured = false;

/** Sets up the Google SDK once. The ID token's audience is the Web client ID, so that is what we pass as webClientId. */
function configureOnce(): void {
  if (configured) return;
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (!webClientId) {
    throw new Error('Google sign-in is not configured. Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID to your .env file.');
  }
  GoogleSignin.configure({ webClientId, iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID });
  configured = true;
}

/** Shows the Google account picker and returns the ID token, or null if the user cancelled.
 *  Throws if Google Play services are missing or Google returned no ID token. */
export async function getGoogleIdToken(): Promise<string | null> {
  configureOnce();
  await GoogleSignin.hasPlayServices();
  const response = await GoogleSignin.signIn();
  if (response.type === 'cancelled') return null;
  const idToken = response.data.idToken;
  if (!idToken) throw new Error('Google did not return an ID token. Please try again.');
  return idToken;
}

/** Forgets the chosen Google account so the picker shows again next time. Failures are ignored. */
export async function googleSignOut(): Promise<void> {
  try {
    configureOnce();
    await GoogleSignin.signOut();
  } catch {
  }
}
