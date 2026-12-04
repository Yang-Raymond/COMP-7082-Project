// The signed-in person's profile photo on the profile screen: loading it, choosing a new one and removing it.
import { useEffect, useRef, useState } from 'react';
import { showNotice } from '../services/dialog';
import {
  getProfilePhoto,
  peekProfilePhoto,
  pickProfilePhoto,
  recoverPickedPhoto,
  removeProfilePhoto,
  shareProfilePhoto,
} from '../services/profilePhoto';

export function useProfilePhoto(userId: number | undefined) {
  // Remembers whose photo it is, so a different account signing in never sees the last one's
  const [photo, setPhoto] = useState<{ userId: number; uri: string | null } | null>(() =>
    userId != null ? { userId, uri: peekProfilePhoto(userId) } : null
  );
  const choosingPhoto = useRef(false);

  useEffect(() => {
    if (userId == null) return;
    let live = true;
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

  /** Opens the photo library, shows the chosen photo straight away, then shares it with other people. */
  const choosePhoto = async () => {
    if (userId == null || choosingPhoto.current) return; // signed out, or a second tap while the library is opening
    choosingPhoto.current = true;
    try {
      const uri = await pickProfilePhoto(userId);
      if (uri) {
        // Show it straight away, then share it. If sharing fails the photo still shows on this phone.
        setPhoto({ userId, uri });
        await shareProfilePhoto(uri);
      }
    } catch (e) {
      showNotice('Profile photo', e instanceof Error ? e.message : "Couldn't save your photo. Try again.");
    }
    // Not in a finally block: React Compiler skips any function that uses one
    choosingPhoto.current = false;
  };

  /** Takes the photo down for everyone, then here. If the server can't be reached the photo stays. */
  const removePhoto = async () => {
    if (userId == null) return;
    try {
      await removeProfilePhoto(userId);
      setPhoto(null);
    } catch (e) {
      showNotice('Profile photo', e instanceof Error ? e.message : "Your photo couldn't be removed.");
    }
  };

  return { photoUri: photo && photo.userId === userId ? photo.uri : null, choosePhoto, removePhoto };
}

/** Just the signed-in person's photo, for screens that only show it (their pins on the Explore map). */
export function useOwnPhotoUri(userId: number | undefined): string | null {
  // Tagged with the account it belongs to so a sign-in change never shows the old one
  const [photo, setPhoto] = useState<{ userId: number; uri: string | null } | null>(null);
  useEffect(() => {
    if (userId == null) return;
    let live = true;
    getProfilePhoto(userId)
      .then((uri) => {
        if (live) setPhoto({ userId, uri });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);
  return photo && photo.userId === userId ? photo.uri : null;
}
