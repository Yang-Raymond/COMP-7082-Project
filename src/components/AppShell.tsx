// The app's shell: owns the tab state, the record -> save flow, the race flow and the sign-in gate, and switches
// between the screens in src/screens/. It also loads per-account settings (units, notification preferences),
// keeps the "challenge ending soon" reminders in step with the To race list, and opens the right tab when a
// push notification is tapped. Every run/race entry point is gated on location:
// if location isn't usable the LocationPermissionScreen is shown full-screen first.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { AuthProvider, SignInPrompt, useAuthContext } from '../auth';
import { colors } from '../constants/ghostTheme';
import { useChallenges } from '../hooks/useChallenges';
import { useCountdown } from '../hooks/useCountdown';
import { LocationProvider, useCurrentPosition } from '../hooks/useCurrentPosition';
import { useLiveHeartbeat } from '../hooks/useLiveHeartbeat';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { RouteDraft, useRouteRecorder } from '../hooks/useRouteRecorder';
import { useSharedRoutes } from '../hooks/useSharedRoutes';
import ChallengeDetailScreen from '../screens/ChallengeDetailScreen';
import ChallengesScreen, { ChallengeTab } from '../screens/ChallengesScreen';
import FriendsScreen from '../screens/FriendsScreen';
import HomeScreen from '../screens/HomeScreen';
import LocationPermissionScreen from '../screens/LocationPermissionScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import RaceScreen from '../screens/RaceScreen';
import RecordScreen from '../screens/RecordScreen';
import YouScreen from '../screens/YouScreen';
import { showNotice } from '../services/dialog';
import { cleanError } from '../services/friends';
import { syncExpiringReminders, type PushPayload } from '../services/notifications';
import { setUploadAccount, uploadPendingRoutes } from '../services/routeSync';
import { fetchRoute } from '../services/serverRoutes';
import { refreshNotificationPrefs, setNotificationPrefs, useNotificationPrefs, DEFAULT_SETTINGS, getSettings } from '../services/settings';
import { setUnits, useUnits } from '../services/units';
import type { ChallengeDetailTarget, ToRaceChallenge } from '../types/challenge';
import { SavedRoute } from '../types/route';
import TabBar, { Tab } from './TabBar';
import { uploadedServerId } from '../services/routeInfo';

/** Root component: wraps the shell in the auth and app-wide location providers. */
export default function AppShell() {
  return (
    <AuthProvider>
      <LocationProvider>
        <Shell />
      </LocationProvider>
    </AuthProvider>
  );
}

/** The shell itself: holds tab/race/record state, loads challenges and shared routes, and renders the active screen plus the tab bar. */
function Shell() {
  const { session, loading, requireAuth, prompt, dismissPrompt } = useAuthContext();
  const [tab, setTab] = useState<Tab>('home');
  const [returnTab, setReturnTab] = useState<Tab | null>(null);
  const [raceRoute, setRaceRoute] = useState<SavedRoute | null>(null);
  const [challengeTab, setChallengeTab] = useState<ChallengeTab>('toRace');
  const [challengeTarget, setChallengeTarget] = useState<ChallengeDetailTarget | null>(null);

  // Action waiting on the location screen. Runs once the user allows location. Always set with setPendingStart(() => action).
  const [pendingStart, setPendingStart] = useState<(() => void) | null>(null);
  const { isLocationUsable } = useCurrentPosition();

  const rec = useRouteRecorder();
  const countdown = useCountdown({ onGo: rec.start });
  // Routes other people shared and who made them: used by Explore and Friends
  const sharedRoutes = useSharedRoutes(session?.user?.id);
  // The signed-in user's challenges (To race, Sent, Finished): used by the Challenges tab and its badge
  const challenges = useChallenges(session?.user?.id);
  // While racing a route that's on the server, tell the server so the route's creator sees "Live now"
  useLiveHeartbeat(raceRoute ? uploadedServerId(raceRoute) : null);

  // The chosen distance unit (km or mi): load it for this account, and re-render every screen when it changes
  useUnits();
  const myId = session?.user?.id;
  // Notification preferences come from the server. The shared store lets this file react to the Settings toggles
  const { expiringSoon } = useNotificationPrefs();
  useEffect(() => {
    if (myId == null) {
      setUnits('km');
      setNotificationPrefs(DEFAULT_SETTINGS.notifications);
      return;
    }
    let live = true;
    getSettings(myId).then((s) => live && setUnits(s.units));
    refreshNotificationPrefs(myId);
    return () => {
      live = false;
    };
  }, [myId]);

  // Keep the local "challenge ends in 6 hours" reminders in step with the To race list and the toggle
  const { toRace } = challenges;
  useEffect(() => {
    if (myId != null) syncExpiringReminders(toRace, expiringSoon);
  }, [myId, toRace, expiringSoon]);
  const [draft, setDraft] = useState<RouteDraft | null>(null);

  /** Switches tab: clears any open race/detail view and reloads the data the new tab shows. */
  const changeTab = (t: Tab) => {
    setRaceRoute(null);
    setChallengeTarget(null);
    setReturnTab(null);
    setTab(t);
    if (t === 'home' || t === 'friends') sharedRoutes.reload(); // pick up new routes from friends
    if (t === 'challenges' || t === 'friends') challenges.reload(); // pick up new challenges 
  };

  /** Opens the tab a tapped push notification points to: Friends for a friend request, otherwise Challenges > To race. */
  const openFromPush = (p: PushPayload) => {
    if (p.type === 'friendRequest') {
      changeTab('friends');
    } else {
      setChallengeTab('toRace');
      changeTab('challenges');
    }
  };

  // Push notifications: register this phone, open the right tab on a tap, refresh badges when one arrives
  usePushNotifications({
    userId: myId,
    onOpen: openFromPush,
    onReceive: () => challenges.reload(),
  });

  // Upload any "Save & Challenge" routes still waiting (saved while offline, or before the server was reachable):
  // when the app starts signed in, when someone signs in, and whenever the app comes back to the foreground
  useEffect(() => {
    setUploadAccount(session);
    if (session) uploadPendingRoutes().catch(() => {});
  }, [session]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') uploadPendingRoutes().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  // After signing in from a prompt, show the tab the user was on before being sent to sign in.
  const activeTab = session && returnTab ? returnTab : tab;

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      </View>
    );
  }

  // Not signed in: always onboarding. Signing out lands here too.
  if (!session) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <OnboardingScreen />
      </View>
    );
  }

  /** Opens the sign-in screen (on the You tab) and remembers the current tab to return to afterwards. */
  const goSignIn = () => {
    setReturnTab(activeTab);
    dismissPrompt();
    setRaceRoute(null);
    setChallengeTarget(null);
    setTab('you');
  };

  /**
   * Runs `action` right away when location is usable. Otherwise parks it in
   * pendingStart so the location screen shows, and the action runs if the user then allows location.
   */
  const whenLocationReady = async (action: () => void) => {
    if (await isLocationUsable()) action();
    else setPendingStart(() => action);
  };

  /** Starts a To race challenge: checks location first, then loads the full route and opens the race. */
  const startToRaceChallenge = (c: ToRaceChallenge) => whenLocationReady(() => loadAndRace(c));

  /** Fetches the challenge's full route from the server and opens the race. Shows a notice if loading fails. */
  const loadAndRace = async (c: ToRaceChallenge) => {
    try {
      const fullRoute = await fetchRoute(c.route.id);
      setChallengeTarget(null);
      setRaceRoute(fullRoute);
    } catch (e) {
      showNotice("Couldn't start challenge", cleanError(e, "Couldn't load this route."));
    }
  };

  let content: React.ReactNode;
  if (raceRoute) {
    content = (
      <RaceScreen
        route={raceRoute}
        rec={rec}
        onExit={() => setRaceRoute(null)}
        onDone={() => setRaceRoute(null)}
        onRunSaved={() => challenges.reload()}
      />
    );
  } else if (activeTab === 'home') {
    content = (
      <HomeScreen
        onRace={(r) =>
          requireAuth('Sign in to race this challenge.', () => whenLocationReady(() => setRaceRoute(r)))
        }
        sharedRoutes={sharedRoutes}
        finishedChallenges={challenges.finished}
        toRaceChallenges={challenges.toRace}
        onAddFriends={() => changeTab('friends')}
        onRecord={() => changeTab('record')}
      />
    );
  } else if (activeTab === 'challenges') {
    content = challengeTarget ? (
      <ChallengeDetailScreen
        target={challengeTarget}
        onBack={() => setChallengeTarget(null)}
        onStart={(r) =>
          whenLocationReady(() => {
            setChallengeTarget(null);
            setRaceRoute(r);
          })
        }
      />
    ) : (
      <ChallengesScreen
        challenges={challenges}
        tab={challengeTab}
        onTabChange={setChallengeTab}
        onOpen={setChallengeTarget}
        onStart={startToRaceChallenge}
        onRecord={() => changeTab('record')}
      />
    );
  } else if (activeTab === 'record') {
    content = (
      <RecordScreen
        rec={rec}
        countdown={countdown}
        draft={draft}
        onDraft={setDraft}
        onSaved={() => changeTab('home')}
        onStart={() => whenLocationReady(countdown.start)}
      />
    );
  } else if (activeTab === 'friends') {
    content = (
      <FriendsScreen
        onSignIn={goSignIn}
        onRace={(r) =>
          requireAuth('Sign in to race this challenge.', () => whenLocationReady(() => setRaceRoute(r)))
        }
        toRace={challenges.toRace}
        onRaceChallenge={startToRaceChallenge}
        sharedRoutes={sharedRoutes}
      />
    );
  } else {
    content = <YouScreen />;
  }

  // Recording, countdown, reviewing a run, challenge details and racing are full-screen in the Figma
  const fullScreen =
    rec.status !== 'idle' ||
    countdown.count !== null ||
    draft !== null ||
    raceRoute !== null ||
    pendingStart !== null ||
    (activeTab === 'challenges' && challengeTarget !== null);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1 }}>
        {pendingStart ? (
          <LocationPermissionScreen
            onAllow={() => {
              const action = pendingStart;
              setPendingStart(null);
              action();
            }}
            onNotNow={() => {
              setPendingStart(null);
              setChallengeTarget(null);
              changeTab('home');
            }}
          />
        ) : (
          content
        )}
      </View>
      {!fullScreen && <TabBar tab={activeTab} onChange={changeTab} badges={{ challenges: challenges.toRaceCount }} />}
      {prompt && <SignInPrompt reason={prompt.reason} onSignIn={goSignIn} onCancel={dismissPrompt} />}
    </View>
  );
}