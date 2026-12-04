// The You tab: profile header, Edit and Share buttons, and two tabs of my routes (pinned, and all of them).
// The work is done elsewhere: useMyRoutes and useProfilePhoto hold the data, and components/profile draws the lists.
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthScreen, signOut, useAuthContext } from '../auth';
import EditProfileModal from '../components/EditProfileModal';
import ActivityList from '../components/profile/ActivityList';
import DeleteAccountModal from '../components/profile/DeleteAccountModal';
import PinnedSection from '../components/profile/PinnedSection';
import ProfileHeader from '../components/ProfileHeader';
import { colors } from '../constants/ghostTheme';
import { useMyRoutes } from '../hooks/useMyRoutes';
import { useProfilePhoto } from '../hooks/useProfilePhoto';
import { changeUsername } from '../services/account';
import { confirmAction, showNotice } from '../services/dialog';
import { getFriends } from '../services/friends';
import { getPinnedIds, savePinnedIds } from '../services/pins';
import { getProfileDetails, ProfileDetails, saveProfileDetails } from '../services/profileDetails';
import SettingsScreen from './SettingsScreen';

type Section = 'pinned' | 'activities';

export default function YouScreen() {
  const insets = useSafeAreaInsets();
  const { isSignedIn, user } = useAuthContext();
  const userId = user?.id;
  const { routes, changingId, changeVisibility, publish } = useMyRoutes(userId);
  const { photoUri, choosePhoto, removePhoto } = useProfilePhoto(userId);
  const [friendCount, setFriendCount] = useState(0);
  const [pinned, setPinned] = useState<string[]>([]);
  const [section, setSection] = useState<Section>('pinned');
  const [showSettings, setShowSettings] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Remembers whose details these are, so a different account signing in never sees the last one's
  const [details, setDetails] = useState<({ userId: number } & ProfileDetails) | null>(null);

  useEffect(() => {
    getFriends().then((f) => setFriendCount(f.length));
    getPinnedIds().then(setPinned);
  }, [userId]);

  useEffect(() => {
    if (userId == null) return;
    let live = true;
    getProfileDetails(userId).then((d) => {
      if (live) setDetails({ userId, ...d });
    });
    return () => {
      live = false;
    };
  }, [userId]);

  if (!isSignedIn || !user) return <AuthScreen />;

  const mine = details?.userId === user.id ? details : null;
  const customName = mine?.displayName ?? '';
  const bio = mine?.bio ?? '';
  const name = customName || user.username.charAt(0).toUpperCase() + user.username.slice(1);

  const updatePins = (ids: string[]) => {
    setPinned(ids);
    savePinnedIds(ids);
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

  // Settings replace the whole tab (all hooks are above, so this early return is safe)
  if (showSettings) {
    return (
      <SettingsScreen
        userId={user.id}
        onBack={() => setShowSettings(false)}
        onLogout={() => signOut()}
        onRemovePhoto={
          photoUri
            ? () => confirmAction('Remove your profile photo?', 'Your initial will show instead.', 'Remove', removePhoto)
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

        {section === 'pinned' ? (
          <PinnedSection routes={routes} pinned={pinned} onChangePins={updatePins} />
        ) : (
          <ActivityList routes={routes} changingId={changingId} onChangeVisibility={changeVisibility} onPublish={publish} />
        )}
      </ScrollView>

      <EditProfileModal
        visible={editing}
        initial={{ displayName: customName, bio }}
        username={user.username}
        onClose={() => setEditing(false)}
        onSave={saveProfile}
        onDeleteAccount={() => {
          setEditing(false);
          setConfirmingDelete(true);
        }}
      />

      <DeleteAccountModal visible={confirmingDelete} userId={user.id} onClose={() => setConfirmingDelete(false)} />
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

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, height: 32 },
  buttons: { flexDirection: 'row', gap: 16, paddingHorizontal: 14, marginTop: 24 },
  btn: { flex: 1, height: 42, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  tabs: { flexDirection: 'row', marginTop: 22, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', gap: 8, paddingTop: 6 },
  underline: { width: 32, height: 2, borderRadius: 1 },
  underlineOn: { backgroundColor: colors.primary },
});
