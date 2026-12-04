// Google sign-in helpers for POST /auth/google: verify a Google ID token, then find, link or create the matching GhostRacer user.
import { OAuth2Client } from "google-auth-library";
import { pool } from "./db";

/** Error with an HTTP status, so the route can answer with the right code and message. */
export class GoogleAuthError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export type GoogleProfile = { sub: string; email: string; emailVerified: boolean };

/** The user columns the sign-in routes need */
export type GoogleUserRow = {
  id: number;
  username: string;
  email: string;
  password_hash: string | null;
  points: number;
};

// One shared client. It caches Google's public signing keys between calls.
const client = new OAuth2Client();

const USER_COLUMNS = "id, username, email, password_hash, points";

/** Checks the ID token's signature, expiry and audience (our Web client ID) and returns the profile.
 *  Anything wrong with the token is a 401. A missing GOOGLE_WEB_CLIENT_ID is a 503 so the rest of the server
 *  still runs without Google configured. Obviously malformed tokens are rejected before any network call. */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleProfile> {
  const audience = process.env.GOOGLE_WEB_CLIENT_ID;
  if (!audience) throw new GoogleAuthError("Google sign-in is not configured", 503);
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)) throw new GoogleAuthError("Invalid Google token", 401);
  try {
    const ticket = await client.verifyIdToken({ idToken, audience });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) throw new Error("Token has no sub or email");
    return {
      sub: payload.sub,
      email: payload.email.trim().toLowerCase(),
      emailVerified: payload.email_verified === true,
    };
  } catch {
    throw new GoogleAuthError("Invalid Google token", 401);
  }
}

/** Decides which account a verified Google profile belongs to:
 *  1. a user with this google_sub then it's that user
 *  2. a user with this email and no Google link, then link it
 *  3. otherwise a new user, which needs a username. If no username is provided, it returns { needsUsername: true } and creates nothing.
 *  `created` is true only when a new row was inserted. Throws GoogleAuthError for unverified email (403), an email
 *  already linked to another Google account (409), or a taken username/email (409). */
export async function resolveGoogleUser(
  profile: GoogleProfile,
  username?: string
): Promise<{ user: GoogleUserRow; created: boolean } | { needsUsername: true }> {
  const email = profile.email.trim().toLowerCase();
  const bySub = await pool.query<GoogleUserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`, [profile.sub]);
  if (bySub.rows[0]) return { user: bySub.rows[0], created: false };

  if (!profile.emailVerified) throw new GoogleAuthError("Your Google email is not verified", 403);

  const byEmail = await pool.query<GoogleUserRow & { google_sub: string | null }>(
    `SELECT ${USER_COLUMNS}, google_sub FROM users WHERE email = $1`,
    [email]
  );
  const existing = byEmail.rows[0];
  if (existing) {
    if (existing.google_sub) {
      throw new GoogleAuthError("This email is already linked to a different Google account", 409);
    }
    
    const linked = await pool.query<GoogleUserRow>(
      `UPDATE users SET google_sub = $1 WHERE id = $2 AND google_sub IS NULL RETURNING ${USER_COLUMNS}`,
      [profile.sub, existing.id]
    );
    if (!linked.rows[0]) {
      throw new GoogleAuthError("This email is already linked to a different Google account", 409);
    }
    return { user: linked.rows[0], created: false };
  }

  if (username === undefined) return { needsUsername: true };
  try {
    const inserted = await pool.query<GoogleUserRow>(
      `INSERT INTO users (username, email, google_sub, password_hash)
       VALUES ($1, $2, $3, NULL)
       RETURNING ${USER_COLUMNS}`,
      [username, email, profile.sub]
    );
    return { user: inserted.rows[0], created: true };
  } catch (e: any) {
    if (e?.code === "23505") {
      throw new GoogleAuthError("An account with this email or username is already registered.", 409);
    }
    throw e;
  }
}
