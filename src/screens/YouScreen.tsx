import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthScreen, signOut, useAuthContext } from '../auth';
import EditProfileModal from '../components/EditProfileModal';
import ProfileHeader from '../components/ProfileHeader';
import RouteSketch from '../components/RouteSketch';
import VisibilityPill from '../components/VisibilityPill';
import { colors } from '../constants/ghostTheme';
import { changeUsername, deleteAccount } from '../services/account';
import { confirmAction, showNotice } from '../services/dialog';
import { formatDateTime, formatKm, formatMinSec } from '../services/format';
import { cleanError, getFriends } from '../services/friends';
import { getPinnedIds, savePinnedIds } from '../services/pins';
import { getProfileDetails, ProfileDetails, removeProfileDetails, saveProfileDetails } from '../services/profileDetails';
import {
  getProfilePhoto,
  peekProfilePhoto,
  pickProfilePhoto,
  recoverPickedPhoto,
  removeProfilePhoto,
  shareProfilePhoto,
} from '../services/profilePhoto';
import { onUploadsChanged, uploadPendingRoutes } from '../services/routeSync';
import { fetchMyRoutes, setRouteVisibility } from '../services/serverRoutes';
import { clearLastLocation, deleteRoutesForUser, getRoutes, updateRoute } from '../services/storage';
import { distanceUnit } from '../services/units';
import { makeUuid } from '../services/uuid';
import { RouteVisibility, SavedRoute } from '../types/route';
import SettingsScreen from './SettingsScreen';

type Section = 'pinned' | 'activities';

export default function YouScreen() {
  const insets = useSafeAreaInsets();
  const { isSignedIn, user } = useAuthContext();
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [pinned, setPinned] = useState<string[]>([]);
  const [section, setSection] = useState<Section>('pinned');
  const [picking, setPicking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Remembers whose details these are, so a different account signing in never sees the last one's
  const [details, setDetails] = useState<({ userId: number } & ProfileDetails) | null>(null);
  // Remembers whose photo it is, so a different account signing in never sees the last one's
  const [photo, setPhoto] = useState<{ userId: number; uri: string | null } | null>(() =>
    user ? { userId: user.id, uri: peekProfilePhoto(user.id) } : null
  );
  // The route whose visibility is being changed on the server, so its switch can't be flipped twice
  const [changingId, setChangingId] = useState<string | null>(null);
  const choosingPhoto = useRef(false);
  const userId = user?.id;

  useEffect(() => {
    let live = true;
    // The last list the server sent, kept so re-reading the phone doesn't drop those routes
    let fromServer: SavedRoute[] = [];
    const loadRoutes = async () => {
      // Phone storage is shared by every account that signs in here, so keep only this account's routes
      const local = (await getRoutes()).filter((x) => x.ownerId === userId);
      const onPhone = new Set(local.map((r) => (r.upload?.state === 'done' ? r.upload.serverId : '')));
      // The phone's copy wins, so pins keep working. The server adds published routes this phone doesn't have.
      const show = () => {
        if (!live) return;
        const extra = fromServer.filter((r) => !onPhone.has(r.id.replace(/^server-/, '')));
        setRoutes([...local, ...extra].sort((a, b) => b.createdAt - a.createdAt));
      };
      show();
      if (userId == null) return;
      try {
        fromServer = await fetchMyRoutes();
        show();
      } catch (e) {
        // Offline or the server is down: the phone's routes stay on screen
        console.warn('[profile] could not load published routes', e);
      }
    };
    loadRoutes();
    getFriends().then((f) => setFriendCount(f.length));
    getPinnedIds().then(setPinned);
    // Uploads finish in the background, so re-read the routes to show "Uploaded" without leaving the tab
    const stopListening = onUploadsChanged(loadRoutes);
    return () => {
      live = false;
      stopListening();
    };
  }, [userId]);

  useEffect(() => {
    if (userId == null) return;
    let live = true;
    getProfileDetails(userId).then((d) => {
      if (live) setDetails({ userId, ...d });
    });
    const show = (uri: string | null) => {
      if (live) setPhoto({ userId, uri });
    };
    getProfilePhoto(userId)
      .then(show)
      // Android may have closed the app while the photo library was open
      .then(() => recoverPickedPhoto(userId))
      .then((uri) => {
        if (!uri) return;
        show(uri);
        return shareProfilePhoto(uri);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);

  if (!isSignedIn || !user) return <AuthScreen />;

  const mine = details?.userId === user.id ? details : null;
  const customName = mine?.displayName ?? '';
  const bio = mine?.bio ?? '';
  const name = customName || user.username.charAt(0).toUpperCase() + user.username.slice(1);
  const photoUri = photo?.userId === user.id ? photo.uri : null;
  // A pinned route that was deleted from Home just drops out here
  const pinnedRoutes = pinned.flatMap((id) => routes.filter((r) => r.id === id));
  const unpinned = routes.filter((r) => !pinned.includes(r.id));

  const updatePins = (ids: string[]) => {
    setPinned(ids);
    savePinnedIds(ids);
  };

  /** Switches one of my uploaded routes between public and private: the server first, then the copy on this phone. */
  const changeVisibility = async (r: SavedRoute, visibility: RouteVisibility) => {
    if (r.upload?.state !== 'done' || changingId) return;
    setChangingId(r.id);
    try {
      await setRouteVisibility(r.upload.serverId, visibility);
      await updateRoute(r.id, { visibility });
      setRoutes((list) => list.map((x) => (x.id === r.id ? { ...x, visibility } : x)));
    } catch (e) {
      showNotice('Route visibility', cleanError(e, "Couldn't change it. Try again."));
    } finally {
      setChangingId(null);
    }
  };

  /**
   * Publishes a route that was saved on this phone only. It is marked the same way "Save & Challenge" marks a new
   * route, so the normal uploader sends it and retries if the phone is offline. It starts private (me and my friends).
   */
  const publish = async (r: SavedRoute) => {
    if (r.upload) return;
    const patch = { clientId: makeUuid(), visibility: 'private' as const, upload: { state: 'pending' as const } };
    await updateRoute(r.id, patch);
    setRoutes((list) => list.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    // The list re-reads itself when the upload pass ends (see onUploadsChanged above)
    uploadPendingRoutes().catch(() => {});
  };

  const shareProfile = async () => {
    const message = `Race my ghost on GhostRacer! Find me at @${user.username}.`;
    try {
      await Share.share({ message });
    } catch {
      // Cancelling the share sheet doesn't throw, so any error means sharing failed. Show the message instead
      showNotice('Share profile', message);
    }
  };

  const saveProfile = async (d: ProfileDetails, newUsername: string) => {
    // Username first, so a "taken" error stops everything and nothing is half-saved
    if (newUsername !== user.username) await changeUsername(newUsername);
    await saveProfileDetails(user.id, d);
    setDetails({ userId: user.id, ...d });
  };

  const removeAccount = async () => {
    if (deletingAccount) return;
    const deletedUserId = user.id;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteAccount();

      // The server has deleted the account. Clear this account's cached profile and route data too.
      const removedRouteIds = await deleteRoutesForUser(deletedUserId).catch(() => [] as string[]);
      await Promise.allSettled([
        removeProfileDetails(deletedUserId),
        removeProfilePhoto(deletedUserId),
        clearLastLocation(),
      ]);
      if (removedRouteIds.length) {
        const currentPins = await getPinnedIds().catch(() => [] as string[]);
        await savePinnedIds(currentPins.filter((id) => !removedRouteIds.includes(id))).catch(() => {});
      }

      setConfirmingDelete(false);
      await signOut();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Couldn't delete your account. Try again.");
    }
    setDeletingAccount(false);
  };

  const choosePhoto = async () => {
    if (choosingPhoto.current) return; // a second tap while the library is opening
    choosingPhoto.current = true;
    const id = user.id;
    try {
      const uri = await pickProfilePhoto(id);
      if (uri) {
        // Show it straight away, then share it. If sharing fails the photo still shows on this phone.
        setPhoto({ userId: id, uri });
        await shareProfilePhoto(uri);
      }
    } catch (e) {
      showNotice('Profile photo', e instanceof Error ? e.message : "Couldn't save your photo. Try again.");
    }
    // Not in a finally block: React Compiler skips any component that uses one
    choosingPhoto.current = false;
  };

  const picker = (
    <View style={s.picker}>
      <View style={s.pickerHead}>
        <Text style={s.pickerTitle}>Choose an activity</Text>
        <Pressable onPress={() => setPicking(false)} hitSlop={8}>
          <Text style={s.link}>Cancel</Text>
        </Pressable>
      </View>
      {unpinned.length === 0 ? (
        <Text style={s.empty}>
          {routes.length === 0 ? 'Record an activity first, then pin it here.' : 'All your activities are pinned.'}
        </Text>
      ) : (
        unpinned.map((r) => (
          <Pressable
            key={r.id}
            style={s.pickRow}
            onPress={() => {
              updatePins([...pinned, r.id]);
              setPicking(false);
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.pickName} numberOfLines={1}>{r.name}</Text>
              <Text style={s.date}>{formatDateTime(r.createdAt)}</Text>
            </View>
            <RouteSketch points={r.points} width={56} height={36} />
          </Pressable>
        ))
      )}
    </View>
  );

  const pinnedUI = (
    <View style={s.pinWrap}>
      {pinnedRoutes.length === 0 && !picking && (
        <View style={s.pinEmpty}>
          <Ionicons name="pin-outline" size={28} color={colors.muted} />
          <Text style={s.pinEmptyText}>Pin your favourite activities to show them off here.</Text>
        </View>
      )}
      {pinnedRoutes.map((r) => (
        <PinnedCard key={r.id} route={r} onUnpin={() => updatePins(pinned.filter((id) => id !== r.id))} />
      ))}
      {picking ? (
        picker
      ) : (
        <Pressable style={s.pinBtn} onPress={() => setPicking(true)}>
          <Text style={s.pinBtnText}>+ Pin an activity</Text>
        </Pressable>
      )}
    </View>
  );

  const activitiesUI =
    routes.length === 0 ? (
      <Text style={[s.empty, { paddingHorizontal: 14 }]}>No activities yet. Tap Record to make your first one.</Text>
    ) : (
      routes.map((r) => (
        <View key={r.id} style={s.activity}>
          <Text style={s.actName} numberOfLines={1}>{r.name}</Text>
          <Text style={s.date}>{formatDateTime(r.createdAt)}{uploadLabel(r)}</Text>
          {r.upload?.state === 'done' && (
            <View style={s.visRow}>
              <Text style={s.visLabel}>Visibility</Text>
              <VisibilityChoice
                value={r.visibility ?? 'private'}
                disabled={changingId !== null}
                onChange={(v) => changeVisibility(r, v)}
              />
            </View>
          )}
          {!r.upload && (
            <View style={s.visRow}>
              <VisibilityPill local />
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => publish(r)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Publish ${r.name}`}>
                <Text style={s.link}>Publish</Text>
              </Pressable>
            </View>
          )}
          <Stats route={r} />
        </View>
      ))
    );

  // Settings replace the whole tab (all hooks are above, so this early return is safe)
  if (showSettings) {
    return (
      <SettingsScreen
        userId={user.id}
        onBack={() => setShowSettings(false)}
        onLogout={() => signOut()}
        onRemovePhoto={
          photoUri
            ? () =>
                confirmAction('Remove your profile photo?', 'Your initial will show instead.', 'Remove', async () => {
                  await removeProfilePhoto(user.id).catch(() => {});
                  setPhoto(null);
                })
            : undefined
        }
      />
    );
  }

  return (
    <View style={[s.root, { paddingTop: insets.top + 8 }]}>
      <View style={s.topRow}>
        <Pressable hitSlop={8} accessibilityLabel="Settings" onPress={() => setShowSettings(true)}>
          <Ionicons name="settings-outline" size={26} color={colors.primary} />
        </Pressable>
      </View>

      {/* The whole page scrolls, so on a small phone the list isn't squeezed under the header */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
        <ProfileHeader
          name={name}
          username={user.username}
          photo={photoUri}
          bio={bio}
          onAddPhoto={choosePhoto}
          stats={[
            { value: routes.length, label: routes.length === 1 ? 'activity' : 'activities' },
            { value: friendCount, label: friendCount === 1 ? 'friend' : 'friends' },
          ]}
        />

        <View style={s.buttons}>
          <Pressable style={s.btn} onPress={() => setEditing(true)}>
            <Text style={s.btnText}>Edit profile</Text>
          </Pressable>
          <Pressable style={s.btn} onPress={shareProfile}>
            <Text style={s.btnText}>Share profile</Text>
          </Pressable>
        </View>

        <View style={s.tabs} accessibilityRole="tablist">
          <SectionTab label="Pinned activities" active={section === 'pinned'} onPress={() => setSection('pinned')}>
            <Ionicons name="apps" size={24} color={section === 'pinned' ? colors.primary : colors.muted} />
          </SectionTab>
          <SectionTab label="All activities" active={section === 'activities'} onPress={() => setSection('activities')}>
            <MaterialIcons name="route" size={26} color={section === 'activities' ? colors.primary : colors.muted} />
          </SectionTab>
        </View>

        {section === 'pinned' ? pinnedUI : activitiesUI}
      </ScrollView>

      <EditProfileModal
        visible={editing}
        initial={{ displayName: customName, bio }}
        username={user.username}
        onClose={() => setEditing(false)}
        onSave={saveProfile}
        onDeleteAccount={() => {
          setEditing(false);
          setDeleteError(null);
          setConfirmingDelete(true);
        }}
      />

      <Modal
        visible={confirmingDelete}
        transparent
        animationType="fade"
        onRequestClose={() =>{ if (!deletingAccount) setConfirmingDelete(false)}}
      >
        <View style={s.deleteBackdrop}>
          <View style={s.deleteCard} accessibilityRole="alert">
            <Text style={s.deleteTitle}>Delete account?</Text>
            <Text style={s.deleteMessage}>
              This is permanent. Your account, uploaded routes, race results, and friend connections will be deleted. Account-linked routes saved on this device will also be removed.
            </Text>
            {deleteError && <Text style={s.deleteError}>{deleteError}</Text>}
            <View style={s.deleteActions}>
              <Pressable
                style={[s.deleteAction, s.cancelDeleteButton]}
                onPress={() => setConfirmingDelete(false)}
                disabled={deletingAccount}
                accessibilityRole="button"
              >
                <Text style={s.cancelDeleteText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[s.deleteAction, s.confirmDeleteButton, deletingAccount && { opacity: 0.6 }]}
                onPress={removeAccount}
                disabled={deletingAccount}
                accessibilityRole="button"
              >
                <Text style={s.confirmDeleteText}>{deletingAccount ? 'Deleting…' : 'Delete'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SectionTab({ label, active, onPress, children }: { label: string; active: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      style={s.tab}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
    >
      {children}
      <View style={[s.underline, active && s.underlineOn]} />
    </Pressable>
  );
}

function PinnedCard({ route, onUnpin }: { route: SavedRoute; onUnpin: () => void }) {
  const [width, setWidth] = useState(0);
  const sketchW = width - 32;
  return (
    <View style={s.pinCard} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[s.pinSketch, { height: Math.max(sketchW * 0.7, 120) }]}>
        {sketchW > 0 && <RouteSketch points={route.points} width={sketchW} height={sketchW * 0.7} />}
      </View>
      <Pressable style={s.unpin} onPress={onUnpin} hitSlop={8} accessibilityLabel={`Unpin ${route.name}`}>
        <Ionicons name="close" size={18} color={colors.primary} />
      </Pressable>
      <Text style={s.actName} numberOfLines={1}>{route.name}</Text>
      <Text style={s.date}>{formatDateTime(route.createdAt)}</Text>
      <Stats route={route} />
    </View>
  );
}

const VISIBILITY_CHOICES = [
  { value: 'private', label: 'Private', icon: 'lock-closed-outline' },
  { value: 'public', label: 'Public', icon: 'globe-outline' },
] as const;

/** Two side-by-side options for who can see an uploaded route. The current one is filled in. */
function VisibilityChoice({
  value,
  disabled,
  onChange,
}: {
  value: RouteVisibility;
  disabled: boolean;
  onChange: (v: RouteVisibility) => void;
}) {
  return (
    <View style={[s.choice, disabled && { opacity: 0.5 }]} accessibilityRole="radiogroup">
      {VISIBILITY_CHOICES.map((c) => {
        const on = c.value === value;
        return (
          <Pressable
            key={c.value}
            style={[s.choiceItem, on && s.choiceItemOn]}
            onPress={() => !on && onChange(c.value)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled }}
            accessibilityLabel={c.value === 'public' ? 'Everyone can see it' : 'Only you and your friends can see it'}
          >
            <Ionicons name={c.icon} size={13} color={on ? colors.onPrimary : colors.text} />
            <Text style={[s.choiceText, on && { color: colors.onPrimary }]}>{c.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** " · Uploaded" and so on for "Save & Challenge" routes; nothing for routes kept on the phone. */
function uploadLabel(route: SavedRoute): string {
  switch (route.upload?.state) {
    case 'done':
      return ' · Uploaded';
    case 'pending':
      return ' · Waiting to upload';
    case 'failed':
      return ` · Upload failed: ${route.upload.error}`;
    default:
      return '';
  }
}

function Stats({ route }: { route: SavedRoute }) {
  return (
    <View style={s.stats}>
      <Stat label="Time" value={formatMinSec(route.durationMs)} unit="min" />
      <Stat label="Distance" value={formatKm(route.distanceMeters)} unit={distanceUnit()} />
    </View>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue}>
        {value} <Text style={s.statUnit}>{unit}</Text>
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, height: 32 },
  buttons: { flexDirection: 'row', gap: 16, paddingHorizontal: 14, marginTop: 24 },
  btn: { flex: 1, height: 42, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  deleteBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'center', padding: 24 },
  deleteCard: { backgroundColor: colors.bg, borderRadius: 18, padding: 22, gap: 14 },
  deleteTitle: { color: colors.primary, fontSize: 20, fontWeight: '800' },
  deleteMessage: { color: colors.text, fontSize: 15, lineHeight: 22 },
  deleteError: { color: colors.behind, fontSize: 13 },
  deleteActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 },
  deleteAction: { minWidth: 96, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  cancelDeleteButton: { backgroundColor: colors.fieldBg, borderWidth: 1, borderColor: colors.border },
  cancelDeleteText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  confirmDeleteButton: { backgroundColor: colors.behind },
  confirmDeleteText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  tabs: { flexDirection: 'row', marginTop: 22, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', gap: 8, paddingTop: 6 },
  underline: { width: 32, height: 2, borderRadius: 1 },
  underlineOn: { backgroundColor: colors.primary },
  empty: { color: colors.muted, fontSize: 14, paddingVertical: 16 },
  // Pinned
  pinWrap: { paddingHorizontal: 30, paddingTop: 22, gap: 16 },
  pinEmpty: {
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: colors.fieldBg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 32,
  },
  pinEmptyText: { color: colors.muted, fontSize: 14, textAlign: 'center' },
  pinCard: { borderRadius: 16, backgroundColor: colors.fieldBg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 2 },
  pinSketch: { alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  unpin: { position: 'absolute', top: 10, right: 10 },
  pinBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBtnText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  picker: { borderRadius: 12, borderWidth: 1, borderColor: colors.lavender, paddingHorizontal: 14, paddingVertical: 10 },
  pickerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  pickerTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  link: { fontSize: 14, color: colors.primary },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  pickName: { fontSize: 15, fontWeight: '600', color: colors.primary },
  // Activities
  activity: { paddingHorizontal: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  visRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  visLabel: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.muted },
  choice: { flexDirection: 'row', padding: 3, borderRadius: 999, backgroundColor: colors.track },
  choiceItem: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  choiceItemOn: { backgroundColor: colors.primary },
  choiceText: { fontSize: 12, fontWeight: '700', color: colors.text },
  actName: { fontSize: 22, fontWeight: '800', color: colors.primary },
  date: { fontSize: 11, color: colors.muted },
  stats: { flexDirection: 'row', marginTop: 10 },
  stat: { minWidth: 88 },
  statLabel: { fontSize: 12, color: colors.muted },
  statValue: { fontSize: 15, fontWeight: '700', color: colors.primary },
  statUnit: { fontSize: 12, fontWeight: '500' },
});