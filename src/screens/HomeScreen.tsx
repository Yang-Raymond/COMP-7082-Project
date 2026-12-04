// Explore screen: map with a search bar and filter chips (All, Run, Ride, Friends, Public, Mine), plus a bottom sheet listing nearby routes.
// Public shows other people's public routes and Mine shows only your own. Tapping a lit chip turns it off; All clears both groups.
// Every listed route gets a pin at its start. Tapping a pin or a card selects the route (draws it and zooms to fit).
// Picking a place in search drops a location pin on it; a new place replaces it and selecting a route clears it.
// The selected card expands to show Distance, Time to beat and a Start button; tapping it again collapses it.
// The list has your own routes (from this phone, plus any you published from another phone) and routes shared
// with you by the server (public + friends'). The header counts only other people's routes as challenges.
// Above the cards is a "Challenged you" section showing who recently raced your routes.
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuthContext } from '../auth';
import AvatarStack from '../components/AvatarStack';
import BottomSheet from '../components/BottomSheet';
import ChallengeCard from '../components/ChallengeCard';
import ExploreEmptyState from '../components/explore/ExploreEmptyState';
import ExploreFilters from '../components/explore/ExploreFilters';
import GhostMap from '../components/GhostMap';
import LocationButton from '../components/LocationButton';
import RecentChallenges from '../components/RecentChallenges';
import { colors } from '../constants/ghostTheme';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { useExploreOwnRoutes } from '../hooks/useExploreOwnRoutes';
import { useOwnPhotoUri } from '../hooks/useProfilePhoto';
import { useRecentChallenges } from '../hooks/useRecentChallenges';
import type { SharedRoutes } from '../hooks/useSharedRoutes';
import { confirmAction, showNotice } from '../services/dialog';
import { formatDistance, haversineDistance } from '../services/distance';
import { type Audience, filterExploreRoutes } from '../services/exploreFilter';
import { cleanError } from '../services/friends';
import type { RecentChallenge } from '../services/recentChallenges';
import { serverIdOf } from '../services/myRoutes';
import { fetchRoute } from '../services/serverRoutes';
import type { FinishedChallenge, ToRaceChallenge } from '../types/challenge';
import type { GhostMapHandle, LatLng } from '../types/map';
import { ActivityType, SavedRoute } from '../types/route';
import LeaderboardScreen from './LeaderboardScreen';
import SearchScreen from './SearchScreen';
import { isOwnedBy, isUploaded, uploadedServerId } from '../services/routeInfo';

const MAX_AVATARS = 3;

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
  const [query, setQuery] = useState('');
  const [activity, setActivity] = useState<ActivityType | null>(null);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [searching, setSearching] = useState(false);
  const [place, setPlace] = useState<LatLng | null>(null);
  const [board, setBoard] = useState<{ id: string; name: string } | null>(null);
  const { position, isLive } = useCurrentPosition();

  const myId = user?.id;
  const { myRoutes, removeRoute } = useExploreOwnRoutes(myId);

  // Local storage is shared by everyone who signs in on this phone, so only show (and allow deleting) the
  // signed-in user's own routes from it. Routes with no ownerId belong to nobody and are hidden.
  const isMine = (r: SavedRoute) => isOwnedBy(r, myId);

  const visible = useMemo(
    () =>
      filterExploreRoutes([...myRoutes, ...shared], info, {
        query,
        activity,
        audience,
        myId,
        // Closest first, but only from a live fix
        position: isLive ? position : null,
      }),
    [myRoutes, shared, info, query, activity, audience, myId, isLive, position]
  );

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

  const myPhotoUri = useOwnPhotoUri(myId);

  // One pin per visible route, placed at its start point, showing who made it. Photos only exist on the
  // owner's phone, so only my own pins can show one. Everyone else gets their initial.
  const pins = useMemo(
    () =>
      visible
        .filter((r) => r.points[0])
        .map((r) => {
          const mine = isOwnedBy(r, user?.id);
          return {
            id: r.id,
            coordinate: r.points[0],
            name: mine ? user?.username : infoOf(r)?.creator,
            photo: mine ? myPhotoUri : undefined,
          };
        }),
    [visible, infoOf, user, myPhotoUri]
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
    const serverId = uploadedServerId(r);
    if (serverId) setBoard({ id: serverId, name: r.name });
    else showNotice('Leaderboard', 'Choose Save & Challenge when you save a route to give it a leaderboard.');
  };

  /** Deletes one of my routes, and collapses its card if it was the open one. */
  const remove = async (r: SavedRoute) => {
    if ((await removeRoute(r)) && r.id === selectedId) setSelectedId(null);
  };

  /** Asks first: deleting can't be undone, and an uploaded route also disappears for everyone else. */
  const confirmRemove = (r: SavedRoute) =>
    confirmAction(
      `Delete ${r.name}?`,
      isUploaded(r)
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

  const cardsUI = noRoutesAtAll ? (
    <ExploreEmptyState onAddFriends={onAddFriends} onRecord={onRecord} />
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
      <View style={[s.top, { paddingTop: insets.top + 10 }]}>
        <ExploreFilters
          query={query}
          onOpenSearch={() => setSearching(true)}
          onClearQuery={() => setQuery('')}
          activity={activity}
          audience={audience}
          onActivity={setActivity}
          onAudience={setAudience}
        />
      </View>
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
  empty: { color: colors.muted, fontSize: 14, paddingVertical: 12 },
});