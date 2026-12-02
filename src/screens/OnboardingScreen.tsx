// Onboarding: the intro pages shown before sign-in. Page 1 is a live Mapbox map of a sample route (GhostMap),
// page 2 is a head-to-head score card. "Get started" and "I already have an account" open the AuthScreen.
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthScreen } from '../auth';
import GhostMap from '../components/GhostMap';
import { DEMO_ROUTE } from '../constants/demoRoute';
import { colors } from '../constants/ghostTheme';
import type { MapGhost } from '../types/map';

// Palette taken from the Figma frames. Move into ghostTheme if you want them app-wide.
const MAROON = '#5B0A24';
const MINT = '#19FFD6';
const INK = '#1A0A10';
const BODY = '#5E5866';
const SEGMENT_OFF = '#D5D6E6';
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const PAGES = [
  {
    title: 'Race anyone.\nAnytime.',
    body: 'Run or ride a route, then challenge friends to beat your time on their own schedule or accept their challenge to see who comes out on top.',
  },
  {
    title: 'Keep score\nwith friends.',
    body: 'Every race adds to your head-to-head record. No need to be in the same place at the same time.',
  },
];

// Dummy ghost for the onboarding preview only: a fixed marker partway along the sample route. No race is running.
const DUMMY_GHOST: MapGhost = { id: 'dummy-ghost', name: 'Ghost', position: DEMO_ROUTE[40], highlight: true };

/**
 * Onboarding map: a live Mapbox map of the sample route, fitted to the hero card, with one dummy ghost on it.
 * It's not interactive, and pointerEvents="none" on its wrapper lets the horizontal paging ScrollView keep the swipe gesture.
 * The "time to beat" card sits on top of the map.
 */
function MapHero() {
  return (
    <View style={s.hero}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GhostMap path={DEMO_ROUTE} ghosts={[DUMMY_GHOST]} fitPath interactive={false} showUser={false} showEndpoints />
      </View>

      <View style={s.beatCard}>
        <View>
          <Text style={s.beatLabel}>TIME TO BEAT</Text>
          <Text style={s.beatTime}>8:32</Text>
        </View>
        <View style={s.aheadPill}>
          <Text style={s.aheadText}>-0:14 ahead</Text>
        </View>
      </View>
    </View>
  );
}

/** One racer line in the score card. `highlight` gives it the mint background and an indent. */
function Row({ name, score, highlight, avatar }: { name: string; score: string; highlight?: boolean; avatar: React.ReactNode }) {
  return (
    <View style={[s.row, highlight ? s.rowHighlight : { marginRight: 20 }, highlight && { marginLeft: 20 }]}>
      <View style={s.avatar}>{avatar}</View>
      <Text style={s.rowName}>{name}</Text>
      <Text style={s.rowScore}>{score}</Text>
    </View>
  );
}

/** Second onboarding page's graphic: a head-to-head score card with three sample racers. */
function ScoreHero() {
  return (
    <View style={[s.hero, s.scoreHero]}>
      <Row name="Jin" score="4–2" avatar={<Text style={s.initial}>J</Text>} />
      <Row name="Russell" score="7–7" highlight avatar={<Text style={s.initial}>R</Text>} />
      <Row name="Raymond" score="1–1" avatar={<Text style={s.initial}>R</Text>} />
    </View>
  );
}

/**
 * First-run screen: two swipeable intro pages, then "Get started" (sign up) or "I already have an account" (sign in).
 * Pages page through a horizontal ScrollView; the dots track the page the user lands on after a swipe.
 */
export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [auth, setAuth] = useState<null | 'signup' | 'signin'>(null);

  // Signing in changes the session, and the shell then swaps this screen out, so there is nothing to do on success.
  if (auth) return <AuthScreen initialMode={auth} onBack={() => setAuth(null)} onSuccess={() => {}} />;

  const last = page === PAGES.length - 1;

  /** Updates the current page after a swipe settles, using the scroll offset and the page width. */
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width) setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  /** "Next" scrolls to the following page; on the last page it opens the sign-up form instead. */
  const next = () => {
    if (last) return setAuth('signup');
    scroller.current?.scrollTo({ x: width * (page + 1), animated: true });
    setPage(page + 1);
  };

  return (
    <View style={[s.root, { paddingTop: insets.top + 44, paddingBottom: Math.max(insets.bottom, 20) }]}>
      <Text style={s.brand}>GHOST RACER</Text>

      <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScrollEnd}
          >
            {PAGES.map((p, i) => (
              <View key={i} style={{ width, paddingHorizontal: 20 }}>
                {i === 0 ? <MapHero /> : <ScoreHero />}
                <View style={s.segments}>
                  {PAGES.map((_, j) => (
                    <View key={j} style={[s.segment, j === page && s.segmentOn]} />
                  ))}
                </View>
                <Text style={s.title}>{p.title}</Text>
                <Text style={s.body}>{p.body}</Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      <View style={{ paddingHorizontal: 20 }}>
        <Pressable style={s.primary} onPress={next} accessibilityRole="button">
          <Text style={s.primaryText}>{last ? 'Get started' : 'Next'}</Text>
          <Ionicons name="arrow-forward" size={16} color="#fff" />
        </Pressable>
        <Pressable onPress={() => setAuth('signin')} hitSlop={10} style={s.secondary}>
          <Text style={s.secondaryText}>I already have an account</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  brand: { paddingHorizontal: 20, fontSize: 16, fontWeight: '800', letterSpacing: 0.4, color: INK, marginBottom: 28 },

  hero: { height: 286, borderRadius: 20, overflow: 'hidden', backgroundColor: '#E9EDF3' },
  beatCard: {
    position: 'absolute', left: 14, right: 14, bottom: 14, backgroundColor: '#fff', borderRadius: 16,
    paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  beatLabel: { fontFamily: MONO, fontSize: 11, letterSpacing: 0.6, color: BODY },
  beatTime: { fontFamily: MONO, fontSize: 26, fontWeight: '700', color: INK },
  aheadPill: { backgroundColor: MINT, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  aheadText: { fontFamily: MONO, fontSize: 14, fontWeight: '700', color: INK },

  scoreHero: { backgroundColor: MAROON, padding: 20, justifyContent: 'center', gap: 10 },
  row: { height: 58, borderRadius: 14, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 12 },
  rowHighlight: { backgroundColor: MINT },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#5865F2', alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#fff', fontWeight: '700', fontSize: 15 },
  rowName: { flex: 1, fontSize: 14, fontWeight: '600', color: INK },
  rowScore: { fontFamily: MONO, fontSize: 15, fontWeight: '700', color: INK },

  segments: { flexDirection: 'row', gap: 4, marginTop: 20, marginBottom: 14 },
  segment: { width: 24, height: 4, borderRadius: 2, backgroundColor: SEGMENT_OFF },
  segmentOn: { backgroundColor: MAROON },

  title: { fontSize: 34, lineHeight: 36, fontWeight: '800', letterSpacing: -0.6, color: INK, marginBottom: 12 },
  body: { fontSize: 16, lineHeight: 23, color: BODY },

  primary: { height: 52, borderRadius: 26, backgroundColor: MAROON, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  secondary: { alignItems: 'center', paddingVertical: 14 },
  secondaryText: { fontSize: 15, fontWeight: '700', color: INK },
});
