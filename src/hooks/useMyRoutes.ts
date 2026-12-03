// The signed-in person's routes for the profile: the ones on this phone plus the ones they published, and the two
// things the profile can do to a route (change who sees it, publish a phone-only one).
import { useEffect, useState } from 'react';
import { showNotice } from '../services/dialog';
import { cleanError } from '../services/friends';
import { mergeMyRoutes } from '../services/myRoutes';
import { onUploadsChanged, uploadPendingRoutes } from '../services/routeSync';
import { fetchMyRoutes, setRouteVisibility } from '../services/serverRoutes';
import { getRoutes, updateRoute } from '../services/storage';
import { makeUuid } from '../services/uuid';
import type { RouteVisibility, SavedRoute } from '../types/route';
import { isPhoneOnly, uploadedServerId } from '../services/routeInfo';

export function useMyRoutes(userId: number | undefined) {
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  // The route whose visibility is being changed on the server, so its switch can't be flipped twice
  const [changingId, setChangingId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // The last list the server sent, kept so re-reading the phone doesn't drop those routes
    let fromServer: SavedRoute[] = [];
    const loadRoutes = async () => {
      const onThisPhone = await getRoutes();
      const show = () => {
        if (!live) return;
        setRoutes(mergeMyRoutes(onThisPhone, fromServer, userId).sort((a, b) => b.createdAt - a.createdAt));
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
    // Uploads finish in the background, so re-read the routes to show "Uploaded" without leaving the tab
    const stopListening = onUploadsChanged(loadRoutes);
    return () => {
      live = false;
      stopListening();
    };
  }, [userId]);

  /** Switches one of my uploaded routes between public and private: the server first, then the copy on this phone. */
  const changeVisibility = async (r: SavedRoute, visibility: RouteVisibility) => {
    const serverId = uploadedServerId(r);
    if (!serverId || changingId) return;
    setChangingId(r.id);
    try {
      await setRouteVisibility(serverId, visibility);
      await updateRoute(r.id, { visibility });
      setRoutes((list) => list.map((x) => (x.id === r.id ? { ...x, visibility } : x)));
    } catch (e) {
      showNotice('Route visibility', cleanError(e, "Couldn't change it. Try again."));
    }
    // Not in a finally block: React Compiler skips any function that uses one
    setChangingId(null);
  };

  /**
   * Publishes a route that was saved on this phone only. It is marked the same way "Save & Challenge" marks a new
   * route, so the normal uploader sends it and retries if the phone is offline. It starts private (me and my friends).
   */
  const publish = async (r: SavedRoute) => {
    if (!isPhoneOnly(r)) return;
    const patch = { clientId: makeUuid(), visibility: 'private' as const, upload: { state: 'pending' as const } };
    await updateRoute(r.id, patch);
    setRoutes((list) => list.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    // The list re-reads itself when the upload pass ends (see onUploadsChanged above)
    uploadPendingRoutes().catch(() => {});
  };

  return { routes, changingId, changeVisibility, publish };
}
