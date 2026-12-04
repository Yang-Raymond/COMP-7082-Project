// Sends push notifications through the Expo Push API. Routes call notifyUsers() after their transaction commits.
// it looks up each user's device tokens, drops users who switched that notification kind off, sends the rest,
// and cleans up tokens Expo says are dead. It never throws, so a push problem can't fail an API request.
import { Expo, type ExpoPushMessage, type ExpoPushTicket } from "expo-server-sdk";
import { pool } from "./db";

const expo = new Expo();

/** The kinds of notification, each tied to one column of notification_prefs. */
export type PushKind = "newChallenges" | "recordTaken" | "friendRequests";

// Column names are fixed here, so interpolating them into SQL below is safe.
const PREF_COLUMN: Record<PushKind, string> = {
  newChallenges: "new_challenges",
  recordTaken: "record_taken",
  friendRequests: "friend_requests",
};
// What a missing notification_prefs row means for each kind. Keep in sync with db/schema.sql.
const PREF_DEFAULT: Record<PushKind, boolean> = { newChallenges: true, recordTaken: true, friendRequests: true };

export interface PushContent {
  title: string;
  body: string;
  /** Delivered to the app with the notification; `type` tells the app which tab to open when it's tapped. */
  data: { type: "challenge" | "record" | "friendRequest"; routeId?: string };
}

/**
 * Notifies the given users. Finds the tokens of users whose preference for `kind` is on (a missing prefs row
 * falls back to the default), sends them in Expo-sized chunks, then deletes any token Expo reports as
 * DeviceNotRegistered. Every error is caught and logged; this function never rejects.
 * Call it as `void notifyUsers(...)` after COMMIT so it can't delay the response.
 */
export async function notifyUsers(userIds: number[], kind: PushKind, content: PushContent): Promise<void> {
  try {
    if (userIds.length === 0) return;
    const col = PREF_COLUMN[kind];
    const { rows } = await pool.query<{ token: string }>(
      `SELECT t.token
         FROM push_tokens t
         LEFT JOIN notification_prefs p ON p.user_id = t.user_id
        WHERE t.user_id = ANY($1::int[]) AND COALESCE(p.${col}, $2::boolean)`,
      [userIds, PREF_DEFAULT[kind]]
    );

    const messages: ExpoPushMessage[] = [];
    for (const { token } of rows) {
      if (!Expo.isExpoPushToken(token)) continue;
      messages.push({ to: token, sound: "default", title: content.title, body: content.body, data: content.data });
    }
    if (messages.length === 0) return;

    const dead: string[] = [];
    for (const chunk of expo.chunkPushNotifications(messages)) {
      try {
        const tickets: ExpoPushTicket[] = await expo.sendPushNotificationsAsync(chunk);
        tickets.forEach((ticket, i) => {
          if (ticket.status === "error") {
            console.warn("push ticket error:", ticket.message);
            if (ticket.details?.error === "DeviceNotRegistered") {
              const to = chunk[i].to;
              if (typeof to === "string") dead.push(to);
            }
          }
        });
      } catch (e) {
        console.error("push chunk failed:", e);
      }
    }
    if (dead.length) await pool.query("DELETE FROM push_tokens WHERE token = ANY($1::text[])", [dead]);
  } catch (e) {
    console.error("notifyUsers failed:", e);
  }
}

/** A user's username for notification text. Falls back to "Someone" and never throws. */
export async function usernameOf(userId: number): Promise<string> {
  try {
    const { rows } = await pool.query<{ username: string }>("SELECT username FROM users WHERE id = $1", [userId]);
    return rows[0]?.username ?? "Someone";
  } catch {
    return "Someone";
  }
}
