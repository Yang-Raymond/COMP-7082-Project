// Route saving. The phone uploads a finished recording; the server keeps the route's path and the
// creator's run with its per-point times, so the route can be raced as a ghost later.
// Finishing a race on a route also settles the caller's part of it as a challenge, if its creator sent it to them (see challenges.ts).
// When a run beats other people's personal best on the route, those people get a "record taken" push (see push.ts).
// Uploads are safe to retry: the phone sends its own clientId (a UUID), and sending the same one twice
// returns the route that's already saved instead of making a copy (sequence diagram 6).
// GET /routes/:id/ghosts lists the runs the app replays as ghosts when racing a route (all challenge people, or the top runners).
// Visibility: a route is 'public' (everyone with the app can see it) or 'private' (its creator and the
// creator's accepted friends). Every endpoint that returns a route by id must use CAN_SEE below.
import { Router, type Request, type Response } from "express";
import type { PoolClient } from "pg";
import { pool } from "./db";
import { notifyUsers, usernameOf } from "./push";
import { requireUser } from "./requireUser";

export const routesRouter = Router();
routesRouter.use(requireUser);

const ACTIVITIES = ["run", "bike"] as const;
type Activity = (typeof ACTIVITIES)[number];

const VISIBILITIES = ["public", "private"] as const;
type Visibility = (typeof VISIBILITIES)[number];

const MAX_POINTS = 20_000; // about 5.5 hours at one GPS fix per second
const MAX_DURATION_MS = 2_147_483_647; // runs.duration_ms and run_points.t_ms are INTEGER
const MAX_DISTANCE_M = 10_000_000; // 10,000 km; anything bigger is a bug, and REAL columns overflow near 3.4e38
const MAX_ELEVATION_GAIN_M = 100_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/; // Postgres rejects \u0000, and the rest have no place in a route name

/**
 * SQL condition: the user whose id is in $2 may see route r.
 * Mine, or public, or made by someone I'm friends with (an accepted request; a pending one doesn't count).
 * Because it runs on every request, removing a friend hides their private routes again right away.
 */
export const CAN_SEE = `(
  r.creator_id = $2                  
  OR r.visibility = 'public'         
  OR EXISTS (                        
    SELECT 1 FROM friendships f
    WHERE f.status = 'accepted'
      AND ((f.requester_id = $2 AND f.addressee_id = r.creator_id)
        OR (f.addressee_id = $2 AND f.requester_id = r.creator_id))
  )
)`;

/** The same shape as SavedRoute in the app (src/types/route.ts), plus the ids the server knows it by. */
interface RouteOut {
  id: string;
  clientId: string;
  name: string;
  createdAt: number;
  points: { lat: number; lng: number; t: number; alt?: number }[];
  distanceMeters: number;
  durationMs: number;
  elevationGainMeters?: number;
  activity: Activity;
  visibility: Visibility;
  ghostName?: string;
}

interface RouteIn {
  clientId: string;
  name: string;
  activity: Activity;
  visibility: Visibility;
  createdAt: number;
  durationMs: number;
  distanceMeters: number;
  elevationGainMeters: number | null;
  lats: number[];
  lngs: number[];
  times: number[];
  alts: (number | null)[];
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Checks a POST /routes body. Returns what's wrong, or the values ready for the database. */
function parseRoute(body: any): { error: string } | { route: RouteIn } {
  const {
    clientId,
    name,
    activity = "run",
    visibility = "private", // an old app that doesn't send it gets the safe default
    createdAt,
    durationMs,
    distanceMeters,
    elevationGainMeters,
    points,
  } = body ?? {};

  if (typeof clientId !== "string" || !UUID.test(clientId)) return { error: "clientId must be a UUID." };
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName || cleanName.length > 100 || CONTROL_CHARS.test(cleanName)) {
    return { error: "name must be 1 to 100 characters of plain text." };
  }
  if (!ACTIVITIES.includes(activity)) return { error: "activity must be \"run\" or \"bike\"." };
  if (!VISIBILITIES.includes(visibility)) return { error: "visibility must be \"public\" or \"private\"." };
  // Between 2020 and a day from now (a day of slack for a phone clock that's off)
  if (!isNum(createdAt) || createdAt < 1_577_836_800_000 || createdAt > Date.now() + 86_400_000) {
    return { error: "createdAt must be a recent time in milliseconds." };
  }
  if (!isNum(durationMs) || durationMs < 0 || durationMs > MAX_DURATION_MS) return { error: "durationMs is out of range." };
  if (!isNum(distanceMeters) || distanceMeters < 0 || distanceMeters > MAX_DISTANCE_M) {
    return { error: "distanceMeters is out of range." };
  }
  if (elevationGainMeters != null && (!isNum(elevationGainMeters) || elevationGainMeters < 0 || elevationGainMeters > MAX_ELEVATION_GAIN_M)) {
    return { error: "elevationGainMeters is out of range." };
  }
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_POINTS) {
    return { error: `points must have 2 to ${MAX_POINTS} entries.` };
  }

  const lats: number[] = [];
  const lngs: number[] = [];
  const times: number[] = [];
  const alts: (number | null)[] = [];
  for (const p of points) {
    if (!isNum(p?.lat) || p.lat < -90 || p.lat > 90 || !isNum(p?.lng) || p.lng < -180 || p.lng > 180) {
      return { error: "Every point needs a valid lat and lng." };
    }
    if (!isNum(p.t) || p.t < 0 || p.t > MAX_DURATION_MS) return { error: "Every point needs t, in milliseconds from the start." };
    const t = Math.round(p.t);
    // The ghost replays these times in order, so they can't go backwards
    if (times.length > 0 && t < times[times.length - 1]) return { error: "Point times must not go backwards." };
    lats.push(p.lat);
    lngs.push(p.lng);
    times.push(t);
    // GPS sometimes reports nonsense altitude; drop it rather than reject the whole route
    alts.push(isNum(p.alt) && p.alt >= -1_000 && p.alt <= 10_000 ? p.alt : null);
  }
  // durationMs is what ranks runs, so it has to cover the recorded points (1 s of slack for rounding)
  if (durationMs + 1_000 < times[times.length - 1]) return { error: "durationMs is shorter than the recorded points." };

  return {
    route: {
      clientId: clientId.toLowerCase(),
      name: cleanName,
      activity,
      visibility,
      createdAt,
      durationMs: Math.round(durationMs),
      distanceMeters,
      elevationGainMeters: elevationGainMeters ?? null,
      lats,
      lngs,
      times,
      alts,
    },
  };
}

/**
 * SQL expression: the points of the run whose id `runIdExpr` evaluates to, as a JSON array of {lat, lng, t, alt?}
 * in recorded order ('[]' when the run has none). `runIdExpr` is a SQL expression from the calling query (such as
 * "best.id"), never user input. Used by SELECT_ROUTES and by GET /routes/:id/ghosts.
 */
const pointsJson = (runIdExpr: string) => `COALESCE(
  (SELECT json_agg(json_strip_nulls(json_build_object('lat', p.lat, 'lng', p.lng, 't', p.t_ms, 'alt', p.alt_m)) ORDER BY p.seq)
   FROM run_points p WHERE p.run_id = ${runIdExpr}), '[]'::json)`;

// The ghost is the fastest run on the route that isn't flagged. Right after saving, that's the creator's own run.
const SELECT_ROUTES = `
  SELECT r.id, r.client_id, r.name, r.activity, r.visibility, r.distance_m, r.elevation_gain_m,
         (extract(epoch FROM r.created_at) * 1000)::float8 AS created_ms,
         best.duration_ms, gu.username AS ghost_username,
         ${pointsJson("best.id")} AS points
  FROM routes r
  JOIN LATERAL (
    SELECT id, user_id, duration_ms FROM runs
    WHERE route_id = r.id AND NOT flagged
    ORDER BY duration_ms, id
    LIMIT 1
  ) best ON TRUE
  JOIN users gu ON gu.id = best.user_id`;

type RouteRow = {
  id: number;
  client_id: string;
  name: string;
  activity: Activity;
  visibility: Visibility;
  distance_m: number;
  elevation_gain_m: number | null;
  created_ms: number;
  duration_ms: number;
  ghost_username: string;
  points: RouteOut["points"];
};

/** Converts a database row into the JSON the app receives (RouteOut) */
const toRouteOut = (r: RouteRow): RouteOut => ({
  id: String(r.id),
  clientId: r.client_id,
  name: r.name,
  createdAt: Math.round(r.created_ms),
  points: r.points,
  distanceMeters: r.distance_m,
  durationMs: r.duration_ms,
  ...(r.elevation_gain_m != null ? { elevationGainMeters: r.elevation_gain_m } : {}),
  activity: r.activity,
  visibility: r.visibility,
  ghostName: r.ghost_username,
});

async function insertRoute(client: PoolClient, userId: number, r: RouteIn): Promise<number | null> {
  const inserted = await client.query<{ id: number }>(
    `INSERT INTO routes (client_id, creator_id, name, activity, path, distance_m, elevation_gain_m, area_key, created_at, visibility)
     VALUES ($1, $2, $3, $4,
             ST_SetSRID(ST_MakeLine(ARRAY(
               SELECT ST_MakePoint(p.lng, p.lat)
               FROM unnest($5::float8[], $6::float8[]) WITH ORDINALITY AS p(lng, lat, i)
               ORDER BY p.i)), 4326)::geography,
             $7, $8,
             ST_GeoHash(ST_SetSRID(ST_MakePoint($5[1], $6[1]), 4326), 5), -- ~5 km cell around the start, for "nearby"
             to_timestamp($9::float8 / 1000),
             $10)
     ON CONFLICT (client_id) DO NOTHING
     RETURNING id`,
    [r.clientId, userId, r.name, r.activity, r.lngs, r.lats, r.distanceMeters, r.elevationGainMeters, r.createdAt, r.visibility]
  );
  if (inserted.rowCount === 0) return null; // this clientId was uploaded before

  const routeId = inserted.rows[0].id;
  const run = await client.query<{ id: number }>(
    `INSERT INTO runs (user_id, route_id, duration_ms, is_record, started_at)
     VALUES ($1, $2, $3, TRUE, to_timestamp($4::float8 / 1000))
     RETURNING id`,
    // The app doesn't send a start time, so estimate it from when the route was saved
    [userId, routeId, r.durationMs, r.createdAt - r.durationMs]
  );
  await client.query(
    `INSERT INTO run_points (run_id, seq, lat, lng, t_ms, alt_m)
     SELECT $1, p.i, p.lat, p.lng, p.t_ms, p.alt_m
     FROM unnest($2::float8[], $3::float8[], $4::int[], $5::real[]) WITH ORDINALITY AS p(lat, lng, t_ms, alt_m, i)`,
    [run.rows[0].id, r.lats, r.lngs, r.times, r.alts]
  );
  return routeId;
}

// POST /routes — save a recorded route. 201 when it's new, 200 when this clientId was already saved.
routesRouter.post("/", async (req: Request, res: Response) => {
  const parsed = parseRoute(req.body);
  if ("error" in parsed) return res.status(400).json({ error: parsed.error });
  const userId: number = res.locals.userId;
  const r = parsed.route;

  // Everything below uses this one connection. The pool only has 3, so asking for a second one while
  // holding this one can leave simultaneous uploads all waiting on each other.
  let client: PoolClient | undefined;
  let failure: Error | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const routeId = await insertRoute(client, userId, r);
    await client.query("COMMIT");

    if (routeId != null) {
      const { rows } = await client.query<RouteRow>(`${SELECT_ROUTES} WHERE r.id = $1`, [routeId]);
      return res.status(201).json(toRouteOut(rows[0]));
    }
    // A retry after a lost reply: send back what's saved, as long as it's this user's route
    const { rows } = await client.query<RouteRow>(`${SELECT_ROUTES} WHERE r.client_id = $1 AND r.creator_id = $2`, [
      r.clientId,
      userId,
    ]);
    if (!rows[0]) return res.status(409).json({ error: "This clientId is already used by another route." });
    res.status(200).json(toRouteOut(rows[0]));
  } catch (e: any) {
    failure = e;
    await client?.query("ROLLBACK").catch(() => {});
    // The account behind the token no longer exists
    if (e?.code === "23503") return res.status(401).json({ error: "Invalid login credentials" });
    console.error("POST /routes failed:", e);
    res.status(500).json({ error: "Server error." });
  } finally {
    // After a failure, throw the connection away instead of reusing one that might be broken
    client?.release(failure);
  }
});

// GET /routes/mine — the signed-in user's saved routes, newest first
routesRouter.get("/mine", async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query<RouteRow>(
      `${SELECT_ROUTES} WHERE r.creator_id = $1 AND r.status = 'active' ORDER BY r.created_at DESC, r.id DESC`,
      [res.locals.userId]
    );
    res.json({ routes: rows.map(toRouteOut) });
  } catch (e) {
    console.error("GET /routes/mine failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});

// GET /routes/shared — routes by other people that I'm allowed to see: public ones and my friends' private ones.
routesRouter.get("/shared", async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query<RouteRow>(
      `${SELECT_ROUTES}
       WHERE r.status = 'active' AND r.creator_id <> $2 AND ${CAN_SEE}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT $1`,
      [50, res.locals.userId]
    );
    res.json({ routes: rows.map(toRouteOut) });
  } catch (e) {
    console.error("GET /routes/shared failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});

// GET /routes/challenges — the most recent races other people ran on YOUR routes, newest first.
// This has to stay above /:id: Express tries routes in order, and /:id would answer 404 for "challenges".
routesRouter.get("/challenges", async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT ru.id AS run_id, r.id AS route_id, r.name AS route_name, u.username, ru.duration_ms,
              (extract(epoch FROM ru.started_at) * 1000)::float8 AS started_ms,
              (SELECT MIN(m.duration_ms) FROM runs m
                WHERE m.route_id = r.id AND m.user_id = r.creator_id AND NOT m.flagged)::int AS my_best
         FROM runs ru
         JOIN routes r ON r.id = ru.route_id
         JOIN users u ON u.id = ru.user_id
        WHERE r.creator_id = $1 AND ru.user_id <> $1 AND r.status = 'active' AND NOT ru.flagged
        ORDER BY ru.started_at DESC, ru.id DESC
        LIMIT 20`,
      [res.locals.userId]
    );
    res.json({
      challenges: rows.map((x) => ({
        runId: x.run_id,
        routeId: String(x.route_id),
        routeName: x.route_name,
        username: x.username,
        durationMs: x.duration_ms,
        startedAt: Math.round(x.started_ms),
        myBestMs: x.my_best,
      })),
    });
  } catch (e) {
    console.error("GET /routes/challenges failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});

// GET /routes/:id — one route with its ghost points, for racing it.
// Only if it's yours, public, or made by a friend. Anything else answers 404, the same as a route that
// doesn't exist, so nobody can tell that a private route is there.
routesRouter.get("/:id", async (req: Request, res: Response) => {
  if (!/^\d{1,9}$/.test(String(req.params.id))) return res.status(404).json({ error: "Route not found." });
  try {
    const { rows } = await pool.query<RouteRow>(
      `${SELECT_ROUTES} WHERE r.id = $1 AND r.status = 'active' AND ${CAN_SEE}`,
      [Number(req.params.id), res.locals.userId]
    );
    if (!rows[0]) return res.status(404).json({ error: "Route not found." });
    res.json(toRouteOut(rows[0]));
  } catch (e) {
    console.error("GET /routes/:id failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});

/** Most ghosts a public race shows. */
const MAX_GHOSTS = 5;

/**
 * GET /routes/:id/ghosts — the runs the app replays as ghosts when racing this route, fastest first, as
 * { ghosts: [{ userId, username, durationMs, isMe, points }] }. 404 unless the route is active and visible
 * to the caller (CAN_SEE), exactly like GET /routes/:id.
 * Two cases:
 *  - Challenge race: the route has a challenge and the caller is its sender or one of its recipients. The ghosts are
 *    everyone in the challenge: the creator's original run (their first run on the route, the same rule as
 *    POST /challenges) plus the settling run of each recipient who has raced it (recipients who haven't, or whose run
 *    was deleted, are skipped).
 *  - Otherwise: the top MAX_GHOSTS people, each with their best non-flagged run on the route (one per person).
 * The caller's own run is included when it qualifies; `isMe` marks it so the app can label it "You".
 */
routesRouter.get("/:id/ghosts", async (req: Request, res: Response) => {
  if (!/^\d{1,9}$/.test(String(req.params.id))) return res.status(404).json({ error: "Route not found." });
  const routeId = Number(req.params.id);
  const me: number = res.locals.userId;
  try {
    const visible = await pool.query(
      `SELECT 1 FROM routes r WHERE r.id = $1 AND r.status = 'active' AND ${CAN_SEE}`,
      [routeId, me]
    );
    if (!visible.rows[0]) return res.status(404).json({ error: "Route not found." });

    // Checks if the user is part of this route's challenge (as its sender or a recipient).
    const inChallenge = await pool.query(
      `SELECT c.sender_id FROM challenges c
       WHERE c.route_id = $1
         AND (c.sender_id = $2
              OR EXISTS (SELECT 1 FROM challenge_recipients cr WHERE cr.route_id = c.route_id AND cr.recipient_id = $2))`,
      [routeId, me]
    );

    // The runs to replay: the challenge's people, or the route's top runners.
    const picked = inChallenge.rows[0]
      ? `SELECT id AS run_id FROM (
           (SELECT id FROM runs WHERE route_id = $1 AND user_id = $2 ORDER BY id LIMIT 1)
           UNION ALL
           (SELECT cr.run_id FROM challenge_recipients cr
            WHERE cr.route_id = $1 AND cr.raced_at IS NOT NULL AND cr.run_id IS NOT NULL)
         ) c(id)`
      : `SELECT run_id FROM (
           SELECT DISTINCT ON (user_id) id AS run_id, duration_ms
           FROM runs WHERE route_id = $1 AND NOT flagged
           ORDER BY user_id, duration_ms, id
         ) best
         ORDER BY duration_ms, run_id
         LIMIT ${MAX_GHOSTS}`;

    const params: number[] = inChallenge.rows[0] ? [routeId, inChallenge.rows[0].sender_id] : [routeId];

    const { rows } = await pool.query<{
      user_id: number;
      username: string;
      duration_ms: number;
      points: RouteOut["points"];
    }>(
      `WITH picked AS (${picked})
       SELECT ru.user_id, u.username, ru.duration_ms, ${pointsJson("ru.id")} AS points
       FROM picked pk
       JOIN runs ru ON ru.id = pk.run_id
       JOIN users u ON u.id = ru.user_id
       ORDER BY ru.duration_ms, ru.id`,
      params
    );
    res.json({
      ghosts: rows.map((r) => ({
        userId: r.user_id,
        username: r.username,
        durationMs: r.duration_ms,
        isMe: r.user_id === me,
        points: r.points,
      })),
    });
  } catch (e) {
    console.error("GET /routes/:id/ghosts failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});

routesRouter.get("/:id/leaderboard", async (req: Request, res: Response) => {
  if (!/^\d{1,9}$/.test(String(req.params.id))) return res.status(404).json({ error: "Route not found." });
  const routeId = Number(req.params.id);
  const me: number = res.locals.userId;

  try {
    const routeRes = await pool.query<{
      id: number;
      name: string;
      distance_m: number;
      activity: Activity;
    }>(
      `SELECT r.id, r.name, r.distance_m, r.activity
       FROM routes r
       WHERE r.id = $1 AND r.status = 'active' AND ${CAN_SEE}`,
      [routeId, me]
    );
    const routeRow = routeRes.rows[0];
    if (!routeRow) return res.status(404).json({ error: "Route not found." });

    const { rows } = await pool.query<{
      user_id: number;
      username: string;
      duration_ms: number;
      started_ms: number;
    }>(
      `WITH best_runs AS (
         SELECT DISTINCT ON (ru.user_id)
           ru.user_id,
           ru.duration_ms,
           (extract(epoch FROM ru.started_at) * 1000)::float8 AS started_ms
         FROM runs ru
         WHERE ru.route_id = $1 AND NOT ru.flagged
         ORDER BY ru.user_id, ru.duration_ms ASC, ru.id ASC
       )
       SELECT b.user_id,
              u.username,
              b.duration_ms,
              b.started_ms
       FROM best_runs b
       JOIN users u ON u.id = b.user_id
       ORDER BY b.duration_ms ASC, b.started_ms ASC`,
      [routeId]
    );

    res.json({
      route: {
        id: String(routeRow.id),
        name: routeRow.name,
        distanceMeters: routeRow.distance_m,
        activity: routeRow.activity,
      },
      entries: rows.map((r) => ({
        rank: rows.filter((other) => other.duration_ms < r.duration_ms).length + 1,
        userId: r.user_id,
        username: r.username,
        durationMs: r.duration_ms,
        startedAt: Math.round(r.started_ms),
        isMe: r.user_id === me,
      })),
    });
  } catch (e) {
    console.error("GET /routes/:id/leaderboard failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});



// POST /routes/:id/visibility — the owner switches a route between public and private. Body: { visibility }.
// (POST, not PATCH, because the app's api() helper only does GET and POST.)
routesRouter.post("/:id/visibility", async (req: Request, res: Response) => {
  if (!/^\d{1,9}$/.test(String(req.params.id))) return res.status(404).json({ error: "Route not found." });
  const visibility = req.body?.visibility;
  if (!VISIBILITIES.includes(visibility)) return res.status(400).json({ error: "visibility must be \"public\" or \"private\"." });
  try {
    const result = await pool.query(
      `UPDATE routes SET visibility = $3 WHERE id = $1 AND creator_id = $2 AND status = 'active'`,
      [Number(req.params.id), res.locals.userId, visibility]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Route not found." });
    res.json({ ok: true, visibility });
  } catch (e) {
    console.error("POST /routes/:id/visibility failed:", e);
    res.status(500).json({ error: "Server error." });
  }
});

// DELETE /routes/:id — hide one of your routes. Its runs are kept, as the "Archived" state in the design doc says.
// Safe to retry: archiving a route that's already archived still answers 204.
// POST /routes/:id/delete — permanently remove one of your routes and its runs from the database.
routesRouter.post("/:id/delete", async (req: Request, res: Response) => {
  if (!/^\d{1,9}$/.test(String(req.params.id))) return res.status(404).json({ error: "Route not found." });
  const routeId = Number(req.params.id);
  const userId: number = res.locals.userId;

  let client: PoolClient | undefined;
  let failure: Error | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");

    // Verify ownership first
    const owned = await client.query(
      `SELECT 1 FROM routes WHERE id = $1 AND creator_id = $2`,
      [routeId, userId]
    );
    if (owned.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Route not found." });
    }

    // Delete dependent rows first so foreign keys don't block the route deletion
    await client.query(
      `DELETE FROM run_points WHERE run_id IN (SELECT id FROM runs WHERE route_id = $1)`,
      [routeId]
    );
    await client.query(`DELETE FROM runs WHERE route_id = $1`, [routeId]);
    await client.query(`DELETE FROM routes WHERE id = $1 AND creator_id = $2`, [routeId, userId]);

    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (e) {
    failure = e as Error;
    await client?.query("ROLLBACK").catch(() => {});
    console.error("POST /routes/:id/delete failed:", e);
    res.status(500).json({ error: "Server error." });
  } finally {
    client?.release(failure);
  }
});

/**
 * Pushes "X beat your time on <route>" to everyone this run just passed. Someone counts as passed when their
 * best non-flagged time is slower than the new run (newMs < best) and the runner's previous best was missing or
 * no faster than theirs (prevBest >= best), so a person is told once per overtake, not on every later fast run.
 * The runner is never notified. Never throws.
 */
async function notifyOvertaken(runnerId: number, routeId: number, newMs: number, prevBest: number | null): Promise<void> {
  try {
    const { rows } = await pool.query<{ user_id: number }>(
      `SELECT user_id
         FROM (SELECT user_id, MIN(duration_ms) AS best
                 FROM runs WHERE route_id = $1 AND user_id <> $2 AND NOT flagged
                GROUP BY user_id) b
        WHERE $3::int < b.best AND ($4::int IS NULL OR $4::int >= b.best)`,
      [routeId, runnerId, newMs, prevBest]
    );
    if (rows.length === 0) return;
    const [name, route] = await Promise.all([
      usernameOf(runnerId),
      pool.query<{ name: string }>("SELECT name FROM routes WHERE id = $1", [routeId]),
    ]);
    await notifyUsers(
      rows.map((r) => r.user_id),
      "recordTaken",
      {
        title: "Record taken",
        body: `${name} beat your time on ${route.rows[0]?.name ?? "a route"}`,
        data: { type: "record", routeId: String(routeId) },
      }
    );
  } catch (e) {
    console.error("record-taken notification failed:", e);
  }
}

// POST /routes/:id/runs — save a finished race on a route you can see (yours or someone else's) and answer with
// your rank. The points are required: the fastest run is the route's ghost, so every run needs its path.
routesRouter.post("/:id/runs", async (req: Request, res: Response) => {
  if (!/^\d{1,9}$/.test(String(req.params.id))) return res.status(404).json({ error: "Route not found." });
  const routeId = Number(req.params.id);
  const me: number = res.locals.userId;
  const { durationMs, startedAt, points } = req.body ?? {};

  if (!isNum(durationMs) || durationMs <= 0 || durationMs > MAX_DURATION_MS) {
    return res.status(400).json({ error: "durationMs is out of range." });
  }
  if (!isNum(startedAt) || startedAt < 1_577_836_800_000 || startedAt > Date.now() + 86_400_000) {
    return res.status(400).json({ error: "startedAt must be a recent time in milliseconds." });
  }
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_POINTS) {
    return res.status(400).json({ error: `points must have 2 to ${MAX_POINTS} entries.` });
  }
  const lats: number[] = [];
  const lngs: number[] = [];
  const times: number[] = [];
  const alts: (number | null)[] = [];
  for (const p of points) {
    if (!isNum(p?.lat) || p.lat < -90 || p.lat > 90 || !isNum(p?.lng) || p.lng < -180 || p.lng > 180) {
      return res.status(400).json({ error: "Every point needs a valid lat and lng." });
    }
    if (!isNum(p.t) || p.t < 0 || p.t > MAX_DURATION_MS) return res.status(400).json({ error: "Every point needs t." });
    const t = Math.round(p.t);
    if (times.length > 0 && t < times[times.length - 1]) {
      return res.status(400).json({ error: "Point times must not go backwards." });
    }
    lats.push(p.lat);
    lngs.push(p.lng);
    times.push(t);
    alts.push(isNum(p.alt) && p.alt >= -1_000 && p.alt <= 10_000 ? p.alt : null);
  }
  if (durationMs + 1_000 < times[times.length - 1]) {
    return res.status(400).json({ error: "durationMs is shorter than the recorded points." });
  }

  let client: PoolClient | undefined;
  let failure: Error | undefined;
  try {
    client = await pool.connect();
    // Only routes you're allowed to see can be raced; anything else answers 404
    const visible = await client.query(`SELECT 1 FROM routes r WHERE r.id = $1 AND r.status = 'active' AND ${CAN_SEE}`, [
      routeId,
      me,
    ]);
    if (!visible.rowCount) return res.status(404).json({ error: "Route not found." });

    await client.query("BEGIN");
    // The runner's best before this run, so we can tell afterwards whose record this run newly beat
    const prev = await client.query<{ best: number | null }>(
      `SELECT MIN(duration_ms)::int AS best FROM runs WHERE route_id = $1 AND user_id = $2 AND NOT flagged`,
      [routeId, me]
    );
    const prevBest = prev.rows[0]?.best ?? null;
    const run = await client.query<{ id: number }>(
      `INSERT INTO runs (user_id, route_id, duration_ms, started_at)
       VALUES ($1, $2, $3, to_timestamp($4::float8 / 1000)) RETURNING id`,
      [me, routeId, Math.round(durationMs), startedAt]
    );
    await client.query(
      `INSERT INTO run_points (run_id, seq, lat, lng, t_ms, alt_m)
       SELECT $1, p.i, p.lat, p.lng, p.t_ms, p.alt_m
       FROM unnest($2::float8[], $3::float8[], $4::int[], $5::real[]) WITH ORDINALITY AS p(lat, lng, t_ms, alt_m, i)`,
      [run.rows[0].id, lats, lngs, times, alts]
    );
    await client.query(
      `UPDATE challenge_recipients cr
          SET run_id = $3, duration_ms = $4, raced_at = now()
         FROM challenges c
        WHERE c.route_id = cr.route_id AND cr.recipient_id = $1 AND cr.raced_at IS NULL
          AND cr.route_id = $2 AND (c.expires_at IS NULL OR c.expires_at > now())`,
      [me, routeId, run.rows[0].id, Math.round(durationMs)]
    );
    await client.query("COMMIT");

    void notifyOvertaken(me, routeId, Math.round(durationMs), prevBest);

    // Your place: how many people have a strictly faster best time, plus one
    const { rows } = await client.query(
      `WITH b AS (
         SELECT user_id, MIN(duration_ms) AS ms FROM runs WHERE route_id = $1 AND NOT flagged GROUP BY user_id
       )
       SELECT (SELECT ms FROM b WHERE user_id = $2)::int AS my_best,
              (SELECT count(*) FROM b WHERE ms < (SELECT ms FROM b WHERE user_id = $2))::int + 1 AS rank,
              (SELECT count(*) FROM b)::int AS total`,
      [routeId, me]
    );
    const d = Math.round(durationMs);
    res.status(201).json({
      rank: rows[0].rank,
      totalRunners: rows[0].total,
      durationMs: d,
      bestMs: rows[0].my_best,
      isPersonalBest: d <= rows[0].my_best,
    });
  } catch (e) {
    failure = e as Error;
    await client?.query("ROLLBACK").catch(() => {});
    console.error("POST /routes/:id/runs failed:", e);
    res.status(500).json({ error: "Server error." });
  } finally {
    client?.release(failure);
  }
});