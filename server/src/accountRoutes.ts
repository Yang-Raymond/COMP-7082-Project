// Account endpoints for the signed-in user: change username, set the profile photo, delete the account, and manage notifications
import type { Request, RequestHandler, Response } from "express";
import { Router } from "express";
import { Expo } from "expo-server-sdk";
import { pool } from "./db";
import { requireUser } from "./requireUser";

export const accountRouter = Router();

// Same login check as friendsRouter: requireUser puts the signed-in user's id in res.locals.userId
accountRouter.use(requireUser);
const uid = (req: Request) => (req.res as Response).locals.userId as number;

const h =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      console.error(`${req.method} ${req.originalUrl} failed:`, e);
      res.status(500).json({ error: "Server error." });
    }
  };

// Change these to match whatever /auth/signup allows
const USERNAME_RE = /^[A-Za-z0-9_.]{3,20}$/;

// Change my username. Answers { user } in the same shape as /auth/me.
accountRouter.post(
  "/username",
  h(async (req, res) => {
    const username = String(req.body?.username ?? "").trim();
    if (!USERNAME_RE.test(username)) {
      return res.status(400).json({ error: "Username must be 3-20 characters: letters, numbers, _ or ." });
    }

    // Someone else already has it (case-insensitive, like the friend search)
    const taken = await pool.query("SELECT 1 FROM users WHERE lower(username) = lower($1) AND id <> $2", [
      username,
      uid(req),
    ]);
    if (taken.rowCount) return res.status(409).json({ error: "That username is already taken." });

    try {
      const { rows } = await pool.query(
        "UPDATE users SET username = $1 WHERE id = $2 RETURNING id, username, email, points",
        [username, uid(req)]
      );
      if (!rows[0]) return res.status(404).json({ error: "User not found." });
      res.json({ user: rows[0] });
    } catch (e: any) {
      // Two people grabbing the same name at the same moment
      if (e?.code === "23505") return res.status(409).json({ error: "That username is already taken." });
      throw e;
    }
  })
);

// Profile photos live in our Cloudinary account. Only links into it are accepted, so nobody can point
// their photo at some other website. The cloud name is public (it is part of every image link).
const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME ?? "bu1f3e7o";
const PHOTO_URL_RE = new RegExp(`^https://res\\.cloudinary\\.com/${CLOUD_NAME}/image/upload/[\\w./-]+$`);

// Save my profile photo link, or remove it with { photoUrl: null }. Answers { photoUrl }.
accountRouter.post(
  "/photo",
  h(async (req, res) => {
    const photoUrl = req.body?.photoUrl ?? null;
    if (photoUrl !== null && (typeof photoUrl !== "string" || photoUrl.length > 300 || !PHOTO_URL_RE.test(photoUrl))) {
      return res.status(400).json({ error: "That isn't a photo link this app can use." });
    }
    await pool.query("UPDATE users SET photo_url = $1 WHERE id = $2", [photoUrl, uid(req)]);
    res.json({ photoUrl });
  })
);

// Permanently delete the account and all data associated with it.
accountRouter.post(
  "/delete",
  h(async (req, res) => {
    const userId = uid(req);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const user = await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
      if (!user.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Account not found." });
      }

      await client.query("DELETE FROM routes WHERE creator_id = $1", [userId]);
      await client.query("DELETE FROM users WHERE id = $1", [userId]);
      await client.query("COMMIT");
      res.json({ ok: true });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  })
);

// Notification preferences. App field name -> column; a user with no row gets the column defaults.
const PREF_FIELDS = {
  newChallenges: "new_challenges",
  recordTaken: "record_taken",
  expiringSoon: "expiring_soon",
  friendRequests: "friend_requests",
} as const;
const PREF_DEFAULTS = { newChallenges: true, recordTaken: true, expiringSoon: false, friendRequests: true };

type PrefRow = { new_challenges: boolean; record_taken: boolean; expiring_soon: boolean; friend_requests: boolean };
const prefsOut = (r: PrefRow) => ({
  newChallenges: r.new_challenges,
  recordTaken: r.record_taken,
  expiringSoon: r.expiring_soon,
  friendRequests: r.friend_requests,
});

// Read my notification preferences as { newChallenges, recordTaken, expiringSoon, friendRequests }.
accountRouter.get(
  "/notifications",
  h(async (req, res) => {
    const { rows } = await pool.query<PrefRow>(
      `SELECT new_challenges, record_taken, expiring_soon, friend_requests FROM notification_prefs WHERE user_id = $1`,
      [uid(req)]
    );
    res.json(rows[0] ? prefsOut(rows[0]) : PREF_DEFAULTS);
  })
);

// Change some of my notification preferences. Takes a partial set of booleans (400 for anything else), upserts
// them (fields left out keep their value) and answers with the full updated set.
accountRouter.post(
  "/notifications",
  h(async (req, res) => {
    const body = req.body ?? {};
    const given: [string, boolean][] = [];
    for (const [field, col] of Object.entries(PREF_FIELDS)) {
      if (!(field in body)) continue;
      if (typeof body[field] !== "boolean") return res.status(400).json({ error: `${field} must be true or false.` });
      given.push([col, body[field]]);
    }
    if (given.length === 0) return res.status(400).json({ error: "Send at least one notification setting." });

    const cols = given.map(([c]) => c);
    const { rows } = await pool.query<PrefRow>(
      `INSERT INTO notification_prefs (user_id, ${cols.join(", ")})
       VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(", ")})
       ON CONFLICT (user_id) DO UPDATE SET ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(", ")}
       RETURNING new_challenges, record_taken, expiring_soon, friend_requests`,
      [uid(req), ...given.map(([, v]) => v)]
    );
    res.json(prefsOut(rows[0]));
  })
);

// Register this device for push notifications. Takes { token, platform }. The token must be an Expo push token.
// If the token was registered under another account, it moves to the user associated with the current session.
accountRouter.post(
  "/push-token",
  h(async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== "string" || !Expo.isExpoPushToken(token)) {
      return res.status(400).json({ error: "That isn't a valid push token." });
    }
    const platform = req.body?.platform === "ios" || req.body?.platform === "android" ? req.body.platform : null;
    await pool.query(
      `INSERT INTO push_tokens (token, user_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
      [token, uid(req), platform]
    );
    res.json({ ok: true });
  })
);

// Stop pushes to a device (called on sign-out). POST because the app's api() helper only does GET and POST.
// Only removes the token if it belongs to me, so nobody can unregister someone else's device.
accountRouter.post(
  "/push-token/delete",
  h(async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== "string" || !token) return res.status(400).json({ error: "token is required." });
    await pool.query("DELETE FROM push_tokens WHERE token = $1 AND user_id = $2", [token, uid(req)]);
    res.json({ ok: true });
  })
);
