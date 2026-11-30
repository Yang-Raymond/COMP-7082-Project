import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Platform, View } from 'react-native';
import { AuthProvider, SignInPrompt, useAuthContext } from '../auth';
import { colors } from '../constants/ghostTheme';
import { useChallenges } from '../hooks/useChallenges';
import { useCountdown } from '../hooks/useCountdown';
import { LocationProvider } from '../hooks/useCurrentPosition';
import { useLiveHeartbeat } from '../hooks/useLiveHeartbeat';
import { RouteDraft, useRouteRecorder } from '../hooks/useRouteRecorder';
import { useSharedRoutes } from '../hooks/useSharedRoutes';
import ChallengeDetailScreen from '../screens/ChallengeDetailScreen';
import ChallengesScreen, { ChallengeTab } from '../screens/ChallengesScreen';
import FriendsScreen from '../screens/FriendsScreen';
import HomeScreen from '../screens/HomeScreen';
import OnboardingScreen from '../screens/OnboardingScreen';
import RaceScreen from '../screens/RaceScreen';
import RecordScreen from '../screens/RecordScreen';
import YouScreen from '../screens/YouScreen';
import { showNotice } from '../services/dialog';
import { cleanError } from '../services/friends';
import { setUploadAccount, uploadPendingRoutes } from '../services/routeSync';
import { fetchRoute } from '../services/serverRoutes';
import { getSettings } from '../services/settings';
import { setUnits, useUnits } from '../services/units';
import type { ChallengeDetailTarget, ToRaceChallenge } from '../types/challenge';
import { SavedRoute } from '../types/route';
import TabBar, { Tab } from './TabBar';

function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.lavender, alignItems: 'center' }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 430,
          backgroundColor: colors.bg,
          overflow: 'hidden',
          ...(Platform.OS === 'web' ? { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border } : {}),
        }}
      >
        {children}
      </View>
    </View>
  );
}

export default function AppShell() {
  return (
    <AuthProvider>
      <LocationProvider>
        <Shell />
      </LocationProvider>
    </AuthProvider>
  );
}

function Shell() {
  const { session, loading, requireAuth, prompt, dismissPrompt } = useAuthContext();
  const [tab, setTab] = useState<Tab>('home');
  const [returnTab, setReturnTab] = useState<Tab | null>(null);
  const [raceRoute, setRaceRoute] = useState<SavedRoute | null>(null);
  const [challengeTab, setChallengeTab] = useState<ChallengeTab>('toRace');
  const [challengeTarget, setChallengeTarget] = useState<ChallengeDetailTarget | null>(null);

  const rec = useRouteRecorder();
  const countdown = useCountdown({ onGo: rec.start });
  // Routes other people shared and who made them: used by Explore and Friends
  const sharedRoutes = useSharedRoutes(session?.user?.id);
  // The signed-in user's challenges (To race, Sent, Finished): used by the Challenges tab and its badge
  const challenges = useChallenges(session?.user?.id);
  // While racing a route that's on the server, tell the server so the route's creator sees "Live now"
  const racing = raceRoute?.upload;
  useLiveHeartbeat(racing?.state === 'done' ? racing.serverId : null);

  // The chosen distance unit (km or mi): load it for this account, and re-render every screen when it changes
  useUnits();
  const myId = session?.user?.id;
  useEffect(() => {
    if (myId == null) {
      setUnits('km');
      return;
    }
    let live = true;
    getSettings(myId).then((s) => live && setUnits(s.units));
    return () => {
      live = false;
    };
  }, [myId]);
  const [draft, setDraft] = useState<RouteDraft | null>(null);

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
      <PhoneFrame>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      </PhoneFrame>
    );
  }

  // Not signed in: always onboarding. Signing out lands here too.
  if (!session) {
    return (
      <PhoneFrame>
        <OnboardingScreen />
      </PhoneFrame>
    );
  }

  const changeTab = (t: Tab) => {
    setRaceRoute(null);
    setChallengeTarget(null);
    setReturnTab(null);
    setTab(t);
    if (t === 'home' || t === 'friends') sharedRoutes.reload(); // pick up new routes from friends
    if (t === 'challenges') challenges.reload(); // pick up new challenges
  };

  const goSignIn = () => {
    setReturnTab(activeTab);
    dismissPrompt();
    setRaceRoute(null);
    setChallengeTarget(null);
    setTab('you');
  };

  const startToRaceChallenge = async (c: ToRaceChallenge) => {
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
        onRace={(r) => requireAuth('Sign in to race this challenge.', () => setRaceRoute(r))}
        sharedRoutes={sharedRoutes}
        onAddFriends={() => changeTab('friends')}
        onRecord={() => changeTab('record')}
      />
    );
  } else if (activeTab === 'challenges') {
    content = challengeTarget ? (
      <ChallengeDetailScreen
        target={challengeTarget}
        onBack={() => setChallengeTarget(null)}
        onStart={(r) => {
          setChallengeTarget(null);
          setRaceRoute(r);
        }}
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
      />
    );
  } else if (activeTab === 'friends') {
    content = (
      <FriendsScreen
        onSignIn={goSignIn}
        onRace={(r) => requireAuth('Sign in to race this challenge.', () => setRaceRoute(r))}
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
    (activeTab === 'challenges' && challengeTarget !== null);

  return (
    <PhoneFrame>
      <View style={{ flex: 1 }}>{content}</View>
      {!fullScreen && <TabBar tab={activeTab} onChange={changeTab} badges={{ challenges: challenges.toRaceCount }} />}
      {prompt && <SignInPrompt reason={prompt.reason} onSignIn={goSignIn} onCancel={dismissPrompt} />}
    </PhoneFrame>
  );
}