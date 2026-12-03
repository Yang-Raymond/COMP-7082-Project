// Explore screen: map with a search bar and filter chips (All, Run, Ride, Friends, Public, Mine), plus a bottom sheet listing nearby routes.
// Public shows other people's public routes and Mine shows only your own. Tapping a lit chip turns it off; All clears both groups.
// Every listed route gets a pin at its start. Tapping a pin or a card selects the route (draws it and zooms to fit).
// Picking a place in search drops a location pin on it; a new place replaces it and selecting a route clears it.
// The selected card expands to show Distance, Time to beat and a Start button; tapping it again collapses it.
// The list has your own routes (from this phone, plus any you published from another phone) and routes shared
// with you by the server (public + friends'). The header counts only other people's routes as challenges.
// Above the cards is a "Challenged you" section showing who recently raced your routes.
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuthContext } from '../auth';
import AvatarStack from '../components/AvatarStack';
import BottomSheet from '../components/BottomSheet';
import ChallengeCard from '../components/ChallengeCard';
import GhostMap from '../components/GhostMap';
import LocationButton from '../components/LocationButton';
import RecentChallenges from '../components/RecentChallenges';
import { colors, shadow } from '../constants/ghostTheme';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { useRecentChallenges } from '../hooks/useRecentChallenges';
import type { SharedRoutes } from '../hooks/useSharedRoutes';
import { confirmAction, showNotice } from '../services/dialog';
import { formatDistance, haversineDistance } from '../services/distance';
import { cleanError } from '../services/friends';
import { getProfilePhoto } from '../services/profilePhoto';
import type { RecentChallenge } from '../services/recentChallenges';
import { appIdFor, archiveRoute, fetchMyRoutes, fetchRoute, serverIdOf } from '../services/serverRoutes';
import { deleteRoute, getRoutes } from '../services/storage';
import type { FinishedChallenge, ToRaceChallenge } from '../types/challenge';
import type { GhostMapHandle, LatLng } from '../types/map';
import { ActivityType, SavedRoute } from '../types/route';
import LeaderboardScreen from './LeaderboardScreen';
import SearchScreen from './SearchScreen';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
/** Audience filter group: routes from friends, other people's public routes, or my own routes. */
type Audience = 'friends' | 'public' | 'mine';

const MAX_AVATARS = 3;

/** Toggleable filter chip under the search bar. Dark when selected. */
function Chip({ label, icon, on, onPress }: { label: string; icon?: IconName; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]}>
      {icon && <Ionicons name={icon} size={14} color={on ? colors.onPrimary : colors.text} />}
      <Text style={[s.chipText, on && { color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

interface Props {
  onRace: (r: SavedRoute) => void;
  /** Shared routes and who made them (loaded once in the app shell). */
  sharedRoutes: SharedRoutes;
  /** Challenges the user has finished, so their cards can say so. */
  finishedChallenges: FinishedChallenge[];
  /** Challenges friends sent the user that are still waiting to be raced. */
  toRaceChallenges: ToRaceChallenge[];
  /** "Add friends" button in the empty state. */
  onAddFriends?: () => void;
  /** "Record a route" button in the empty state. */
  onRecord?: () => void;
}

export default function HomeScreen({ onRace, sharedRoutes, finishedChallenges, toRaceChallenges, onAddFriends, onRecord }: Props) {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<GhostMapHandle>(null);
  const [following, setFollowing] = useState(false);
  const { user } = useAuthContext();
  const { shared, info, infoOf } = sharedRoutes;
  const recent = useRecentChallenges(user?.id);
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  const [query, setQuery] = useState('');
  const [activity, setActivity] = useState<ActivityType | null>(null);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [searching, setSearching] = useState(false);
  const [place, setPlace] = useState<LatLng | null>(null);
  const [board, setBoard] = useState<{ id: string; name: string } | null>(null);
  const { position, isLive } = useCurrentPosition();

  const myId = user?.id;
  // The routes I have published, from the server. Tagged with the account so a sign-in change never shows the old ones.
  const [published, setPublished] = useState<{ userId: number; routes: SavedRoute[] } | null>(null);

  useEffect(() => {
    getRoutes().then(setRoutes);
  }, []);

  useEffect(() => {
    if (myId == null) return;
    let live = true;
    fetchMyRoutes()
      .then((list) => {
        if (live) setPublished({ userId: myId, routes: list });
      })
      // Offline or the server is down: the phone's routes are still shown
      .catch((e) => console.warn('[explore] could not load my published routes', e));
    return () => {
      live = false;
    };
  }, [myId]);

  // Local storage is shared by everyone who signs in on this phone, so only show (and allow deleting) the
  // signed-in user's own routes from it. Routes with no ownerId belong to nobody and are hidden.
  const isMine = (r: SavedRoute) => r.ownerId === user?.id;

  // My routes: the ones on this phone, plus any published ones this phone doesn't have (recorded on another phone).
  // The server's copies are marked as mine so the rest of the screen treats both kinds the same.
  const myRoutes = useMemo(() => {
    const local = routes.filter((r) => r.ownerId === myId);
    const onPhone = new Set(local.map((r) => (r.upload?.state === 'done' ? r.upload.serverId : '')));
    const extra =
      published && published.userId === myId
        ? published.routes.filter((r) => !onPhone.has(serverIdOf(r.id))).map((r) => ({ ...r, ownerId: myId }))
        : [];
    return [...local, ...extra];
  }, [routes, published, myId]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [...myRoutes, ...shared].filter((r) => {
      const i = info[serverIdOf(r.id)];
      return (
        (r.name.toLowerCase().includes(q) || (i?.creator ?? '').toLowerCase().includes(q)) &&
        (activity === null || (r.activity ?? 'run') === activity) &&
        (audience !== 'friends' || !!i?.byFriend) &&
        (audience !== 'public' || (r.visibility === 'public' && r.ownerId !== myId)) &&
        (audience !== 'mine' || r.ownerId === myId)
      );
    });
    // Closest first once we have a live location
    if (isLive && position) {
      const d = (r: SavedRoute) => (r.points[0] ? haversineDistance(position, r.points[0]) : Infinity);
      list.sort((a, b) => d(a) - d(b));
    }
    return list;
  }, [myRoutes, shared, info, query, activity, audience, myId, isLive, position]);

  // Server route ids of the challenges friends sent me that I have already raced
  const finishedIds = useMemo(
    () => new Set(finishedChallenges.filter((c) => c.role === 'received').map((c) => c.id)),
    [finishedChallenges]
  );

  // Server route ids of every challenge a friend really sent me, raced or not. A friend's route that isn't in
  // here was only shared, so its card must not say "challenged you".
  const challengedIds = useMemo(
    () => new Set([...toRaceChallenges.map((c) => c.id), ...finishedIds]),
    [toRaceChallenges, finishedIds]
  );

  // The people behind the visible challenges, closest first, for the avatars next to the title
  const nearbyNames = useMemo(() => {
    const names: string[] = [];
    for (const r of visible) {
      const who = isMine(r) ? undefined : infoOf(r)?.creator;
      if (who && !names.includes(who)) names.push(who);
      if (names.length === MAX_AVATARS) break;
    }
    return names;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, infoOf, user?.id]);

  // Route currently highlighted on the map and expanded in the list
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(() => visible.find((r) => r.id === selectedId), [visible, selectedId]);

  // My own profile photo, for my pins. Tagged with the account it belongs to so a sign-in change never shows the old one.
  const [myPhoto, setMyPhoto] = useState<{ userId: number; uri: string | null } | null>(null);
  useEffect(() => {
    if (myId == null) return;
    let live = true;
    getProfilePhoto(myId)
      .then((uri) => {
        if (live) setMyPhoto({ userId: myId, uri });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [myId]);

  // One pin per visible route, placed at its start point, showing who made it. Photos only exist on the
  // owner's phone, so only my own pins can show one. Everyone else gets their initial.
  const pins = useMemo(
    () =>
      visible
        .filter((r) => r.points[0])
        .map((r) => {
          const mine = r.ownerId === user?.id;
          return {
            id: r.id,
            coordinate: r.points[0],
            name: mine ? user?.username : infoOf(r)?.creator,
            photo: mine ? (myPhoto && myPhoto.userId === user?.id ? myPhoto.uri : null) : undefined,
          };
        }),
    [visible, infoOf, user, myPhoto]
  );

  /** Highlights a route, removes any searched-place pin and zooms the map to fit the route. */
  const selectRoute = (r: SavedRoute) => {
    setSelectedId(r.id);
    setPlace(null);
    mapRef.current?.fitTo(r.points);
  };

  /** Card tap: expands the card and fits the route on the map; tapping the open card collapses it. */
  const onCardPress = (r: SavedRoute) => {
    if (r.id === selectedId) setSelectedId(null);
    else selectRoute(r);
  };

  /** Pin tap: selects (and expands) the route */
  const onPinPress = (id: string) => {
    const r = visible.find((v) => v.id === id);
    if (r) selectRoute(r);
  };

  /** Opens the leaderboard of an uploaded route. A route that only lives on this phone has none. */
  const openBoard = (r: SavedRoute) => {
    const up = r.upload;
    if (up?.state === 'done') setBoard({ id: up.serverId, name: r.name });
    else showNotice('Leaderboard', 'Choose Save & Challenge when you save a route to give it a leaderboard.');
  };

  /** Deletes one of your own routes. If it was uploaded, it is removed on the server too, so friends stop seeing it. */
  const remove = async (r: SavedRoute) => {
    if (!isMine(r)) return;
    const up = r.upload;
    if (up?.state === 'done') {
      try {
        await archiveRoute(up.serverId);
      } catch (e) {
        showNotice('Delete route', cleanError(e, "Couldn't delete it from the server. Try again."));
        return;
      }
    }
    await deleteRoute(r.id);
    if (r.id === selectedId) setSelectedId(null);
    setRoutes(await getRoutes());
    // Drop it from the server's list too, or a route that isn't on this phone would stay on screen
    if (up?.state === 'done') {
      const gone = appIdFor(up.serverId);
      setPublished((p) => (p ? { ...p, routes: p.routes.filter((x) => x.id !== gone) } : p));
    }
  };

  /** Asks first: deleting can't be undone, and an uploaded route also disappears for everyone else. */
  const confirmRemove = (r: SavedRoute) =>
    confirmAction(
      `Delete ${r.name}?`,
      r.upload?.state === 'done'
        ? "It will be removed from this phone and for everyone who can see it. This can't be undone."
        : "It will be removed from this phone. This can't be undone.",
      'Delete',
      () => void remove(r),
    );

  /** "0.6 km" from a live fix to the start of a route someone raced. */
  const awayOfChallenge = (c: RecentChallenge) =>
    isLive && position ? formatDistance(haversineDistance(position, { lat: c.startLat, lng: c.startLng })) : null;

  /** Start on a "challenged you" card: load the route from the server (its ghost is the fastest run) and race it. */
  const startChallenge = async (c: RecentChallenge) => {
    try {
      onRace(await fetchRoute(c.routeId));
    } catch (e) {
      showNotice('Challenge', cleanError(e, "Couldn't load that route."));
    }
  };

  // Every route I can see, for the search screen to look through
  const allRoutes = useMemo(() => [...myRoutes, ...shared], [myRoutes, shared]);

  /** A route was picked in search: close search, expand its card and fit it on the map. */
  const pickRoute = (r: SavedRoute) => {
    setSearching(false);
    setQuery('');
    setActivity(null);
    setAudience(null);
    selectRoute(r);
  };

  /** A place was picked in search: close search, drop a pin on it (replacing any earlier one) and show the area around it. */
  const pickPlace = ({ lat, lng }: { lat: number; lng: number }) => {
    setSearching(false);
    setPlace({ lat, lng });
    const d = 0.004; // about 450 m each way
    mapRef.current?.fitTo([
      { lat: lat - d, lng: lng - d },
      { lat: lat + d, lng: lng + d },
    ]);
  };

  const noRoutesAtAll = myRoutes.length + shared.length === 0;

  const searchUI = (
    <>
      <Pressable style={[s.search, shadow]} onPress={() => setSearching(true)} accessibilityRole="search">
        <Ionicons name="search" size={18} color={colors.text} />
        <Text style={[s.searchText, !query && { color: colors.muted }]} numberOfLines={1}>
          {query || 'Search routes'}
        </Text>
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        <Chip
          label="All"
          on={activity === null && audience === null}
          onPress={() => {
            setActivity(null);
            setAudience(null);
          }}
        />
        <Chip label="Run" icon="walk" on={activity === 'run'} onPress={() => setActivity(activity === 'run' ? null : 'run')} />
        <Chip label="Ride" icon="bicycle" on={activity === 'bike'} onPress={() => setActivity(activity === 'bike' ? null : 'bike')} />
        <Chip label="Friends" icon="people-outline" on={audience === 'friends'} onPress={() => setAudience(audience === 'friends' ? null : 'friends')} />
        <Chip label="Public" icon="globe-outline" on={audience === 'public'} onPress={() => setAudience(audience === 'public' ? null : 'public')} />
        <Chip label="Mine" icon="person-outline" on={audience === 'mine'} onPress={() => setAudience(audience === 'mine' ? null : 'mine')} />
      </ScrollView>
    </>
  );

  const emptyUI = (
    <View style={{ gap: 12, paddingTop: 4 }}>
      <Text style={s.emptyBody}>Add friends to get challenges, or record a route and be the first ghost here.</Text>
      <Pressable style={({ pressed }) => [s.start, pressed && { opacity: 0.8 }]} onPress={onAddFriends}>
        <Ionicons name="person-add-outline" size={16} color={colors.onPrimary} />
        <Text style={s.startText}>Add friends</Text>
      </Pressable>
      <Pressable style={({ pressed }) => [s.outlined, pressed && { opacity: 0.7 }]} onPress={onRecord}>
        <Ionicons name="radio-button-on-outline" size={16} color={colors.primary} />
        <Text style={s.outlinedText}>Record a route</Text>
      </Pressable>
    </View>
  );

  const cardsUI = noRoutesAtAll ? (
    emptyUI
  ) : (
    <>
      <RecentChallenges
        items={recent}
        awayOf={awayOfChallenge}
        onStart={startChallenge}
        onBoard={(c) => setBoard({ id: c.routeId, name: c.routeName })}
      />
      {visible.length === 0 ? (
        <Text style={s.empty}>No routes match your search.</Text>
      ) : (
        visible.map((r) => {
          const start = r.points[0];
          // Only measure from a live fix, never from a stale stored location.
          const away = isLive && position && start ? formatDistance(haversineDistance(position, start)) : null;
          const mine = isMine(r);
          return (
            <ChallengeCard
              key={r.id}
              route={r}
              mine={mine}
              info={infoOf(r)}
              owner={mine ? user?.username : infoOf(r)?.creator}
              away={away}
              challenged={!mine && challengedIds.has(serverIdOf(r.id))}
              finished={!mine && finishedIds.has(serverIdOf(r.id))}
              expanded={r.id === selectedId}
              onPress={() => onCardPress(r)}
              onStart={() => onRace(r)}
              onBoard={() => openBoard(r)}
              onDelete={mine ? () => confirmRemove(r) : undefined}
            />
          );
        })
      )}
    </>
  );

  // My own routes aren't challenges, so the header only counts other people's
  const challengeCount = visible.filter((r) => !isMine(r)).length;
  const mineCount = visible.length - challengeCount;
  let sheetTitle: string;
  if (noRoutesAtAll) sheetTitle = 'No ghosts around yet';
  else if (audience === 'mine') sheetTitle = `${mineCount} of your ${mineCount === 1 ? 'route' : 'routes'}`;
  else if (challengeCount === 0) sheetTitle = 'No challenges nearby';
  else sheetTitle = `${challengeCount} ${challengeCount === 1 ? 'challenge' : 'challenges'} nearby`;

  const map = <GhostMap ref={mapRef} center={position} showUser={isLive} pins={pins} placePin={place} onPinPress={onPinPress} path={selected?.points} onFollowChange={setFollowing} />;

  if (board) return <LeaderboardScreen routeId={board.id} routeName={board.name} onBack={() => setBoard(null)} />;

  return (
    <View style={s.root}>
      <View style={StyleSheet.absoluteFill}>{map}</View>
      <View style={[s.top, { paddingTop: insets.top + 10 }]}>{searchUI}</View>
      <BottomSheet
        title={sheetTitle}
        titleLeft={noRoutesAtAll ? undefined : <AvatarStack names={nearbyNames} />}
        accessory={<LocationButton mapRef={mapRef} following={following} />}
      >
        {cardsUI}
      </BottomSheet>
      {searching && user?.id != null && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]}>
          <SearchScreen
            userId={user.id}
            routes={allRoutes}
            infoOf={infoOf}
            position={position}
            isLive={isLive}
            initialQuery={query}
            onBack={() => setSearching(false)}
            onSelectRoute={pickRoute}
            onSelectPlace={pickPlace}
            onSubmitQuery={(text) => {
              setQuery(text);
              setSearching(false);
            }}
          />
        </View>
      )}
    </View>
  );
}


const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, gap: 10 },

  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 26, paddingHorizontal: 18, height: 48 },
  searchText: { flex: 1, fontSize: 14, color: colors.text },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, ...shadow, shadowOpacity: 0.08 },
  chipOn: { backgroundColor: colors.text },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },

  empty: { color: colors.muted, fontSize: 14, paddingVertical: 12 },
  emptyBody: { fontSize: 14, lineHeight: 20, color: colors.muted },
  start: { height: 48, borderRadius: 24, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  startText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  outlined: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  outlinedText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
});