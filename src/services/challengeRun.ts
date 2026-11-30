// Helper for the "Challenge your friends" flow: pushes a just-saved route to the server right away (instead of
// waiting for the background uploader) and reports the server's id for it, or why it couldn't be uploaded.
import { uploadPendingRoutes } from './routeSync';
import { getRoutes } from './storage';

/**
 * Uploads the pending routes now, then reads the saved route `routeId` back and checks its upload state.
 * Resolves with the server's route id when it is uploaded. Throws if the server refused the route (a retry
 * can't help; the message is the server's reason) or if it is still pending (offline, server down or timed out),
 * so the caller can show the error and let the user retry.
 */
export async function uploadRouteNow(routeId: string): Promise<string> {
  await uploadPendingRoutes();
  const route = (await getRoutes()).find((r) => r.id === routeId);
  const upload = route?.upload;
  if (upload?.state === 'done') return upload.serverId;
  if (upload?.state === 'failed') throw new Error(upload.error);
  throw new Error("Couldn't upload your run. Check your connection and try again.");
}
