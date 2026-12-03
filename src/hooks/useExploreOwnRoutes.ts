// My own routes for the Explore screen: the ones on this phone plus the ones I published, and deleting one of them.
import { useEffect, useMemo, useState } from 'react';
import { showNotice } from '../services/dialog';
import { cleanError } from '../services/friends';
import { appIdFor, mergeMyRoutes } from '../services/myRoutes';
import { archiveRoute, fetchMyRoutes } from '../services/serverRoutes';
import { deleteRoute, getRoutes } from '../services/storage';
import type { SavedRoute } from '../types/route';
import { isOwnedBy, uploadedServerId } from '../services/routeInfo';

export function useExploreOwnRoutes(myId: number | undefined) {
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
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

  // The ones on this phone, plus any published ones this phone doesn't have (recorded on another phone).
  // The server's copies are marked as mine so the rest of the screen treats both kinds the same.
  const myRoutes = useMemo(
    () => mergeMyRoutes(routes, published && published.userId === myId ? published.routes : [], myId),
    [routes, published, myId],
  );

  /**
   * Deletes one of my routes. If it was uploaded it is removed on the server first, so friends stop seeing it.
   * Returns false, after telling the user, when the server couldn't be reached and nothing was deleted.
   */
  const removeRoute = async (r: SavedRoute): Promise<boolean> => {
    if (!isOwnedBy(r, myId)) return false;
    const serverId = uploadedServerId(r);
    if (serverId) {
      try {
        await archiveRoute(serverId);
      } catch (e) {
        showNotice('Delete route', cleanError(e, "Couldn't delete it from the server. Try again."));
        return false;
      }
    }
    await deleteRoute(r.id);
    setRoutes(await getRoutes());
    // Drop it from the server's list too, or a route that isn't on this phone would stay on screen
    if (serverId) {
      const gone = appIdFor(serverId);
      setPublished((p) => (p ? { ...p, routes: p.routes.filter((x) => x.id !== gone) } : p));
    }
    return true;
  };

  return { myRoutes, removeRoute };
}
