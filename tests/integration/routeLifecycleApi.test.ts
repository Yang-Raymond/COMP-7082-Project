import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';

type ApiResponse = { status: number; body: any };
type TestAccount = { id: number; username: string; email: string; token: string };
type TestApp = { listen: (port: number, hostname: string) => Server };
type TestPool = {
  query<Row = any>(sql: string, values?: any[]): Promise<{ rows: Row[]; rowCount: number | null }>;
  end(): Promise<void>;
};

async function request(baseUrl: string, path: string, body?: unknown, token?: string): Promise<ApiResponse> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const unique = randomUUID().replaceAll('-', '').slice(0, 10);
const password = 'test-password-123';

describe(
  'Route lifecycle API',
  {
    concurrency: false,
    skip: testDatabaseUrl ? false : 'Set TEST_DATABASE_URL to a dedicated local database whose name ends in _test.',
  },
  () => {
    let app: TestApp;
    let pool: TestPool | undefined;
    let server: Server | undefined;
    let baseUrl = '';
    let owner: TestAccount | undefined;
    let runner: TestAccount | undefined;
    const clientIds = new Set<string>();

    const getAccounts = () => {
      if (!owner || !runner) throw new Error('Route lifecycle account fixtures were not initialized.');
      return { owner, runner };
    };

    const makeUpload = () => ({
      clientId: randomUUID(),
      name: `route-lifecycle-${unique}`,
      activity: 'run',
      visibility: 'private',
      createdAt: Date.now() - 60_000,
      durationMs: 10_000,
      distanceMeters: 120,
      elevationGainMeters: 4,
      points: [
        { lat: 49.25, lng: -123.1, t: 0, alt: 12.5 },
        { lat: 49.2502, lng: -123.1002, t: 5_000, alt: 13 },
        { lat: 49.2504, lng: -123.1004, t: 10_000, alt: 14 },
      ],
    });

    const pointsForDuration = (upload: ReturnType<typeof makeUpload>, durationMs: number) =>
      upload.points.map((point, index) => ({
        ...point,
        t: Math.round((durationMs * index) / (upload.points.length - 1)),
      }));

    const createRoute = async () => {
      const { owner } = getAccounts();
      const upload = makeUpload();
      clientIds.add(upload.clientId);
      const response = await request(baseUrl, '/routes', upload, owner.token);
      assert.equal(response.status, 201, 'route fixture should be created');
      assert.ok(response.body.id, 'created route should have an id');
      return { upload, routeId: String(response.body.id), response };
    };

    before(async () => {
      const databaseUrl = new URL(testDatabaseUrl!);
      assert.ok(
        ['localhost', '127.0.0.1', '::1', '[::1]'].includes(databaseUrl.hostname),
        'TEST_DATABASE_URL must point to a local database so tests cannot modify hosted data.'
      );
      assert.ok(
        decodeURIComponent(databaseUrl.pathname).endsWith('_test'),
        'TEST_DATABASE_URL database name must end in _test.'
      );

      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = testDatabaseUrl;
      process.env.DATABASE_SSL = 'false';
      process.env.JWT_SECRET = 'test-only-secret-for-route-lifecycle-tests';

      const [{ app: testApp }, { pool: testPool }] = await Promise.all([
        import('../../server/src/index'),
        import('../../server/src/db'),
      ]);
      app = testApp as TestApp;
      pool = testPool as TestPool;

      const schema = await readFile(resolve(__dirname, '../../db/schema.sql'), 'utf8');
      await pool.query(schema);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS live_races (
          user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          route_id integer NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
          last_seen timestamptz NOT NULL DEFAULT now()
        )
      `);

      const activeServer = app.listen(0, '127.0.0.1');
      server = activeServer;
      await new Promise<void>((resolveListen, rejectListen) => {
        activeServer.once('listening', resolveListen);
        activeServer.once('error', rejectListen);
      });
      const address = activeServer.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${address.port}`;

      const ownerUsername = `o${unique}`;
      const runnerUsername = `r${unique}`;
      const ownerSignup = await request(baseUrl, '/auth/signup', {
        username: ownerUsername,
        email: `owner-${unique}@example.test`,
        password,
      });
      const runnerSignup = await request(baseUrl, '/auth/signup', {
        username: runnerUsername,
        email: `runner-${unique}@example.test`,
        password,
      });
      assert.equal(ownerSignup.status, 201);
      assert.equal(runnerSignup.status, 201);
      owner = {
        id: ownerSignup.body.user.id,
        username: ownerUsername,
        email: `owner-${unique}@example.test`,
        token: ownerSignup.body.token,
      };
      runner = {
        id: runnerSignup.body.user.id,
        username: runnerUsername,
        email: `runner-${unique}@example.test`,
        token: runnerSignup.body.token,
      };
    });

    after(async () => {
      if (server?.listening) {
        await new Promise<void>((resolveClose, rejectClose) => {
          server!.close((error) => (error ? rejectClose(error) : resolveClose()));
        });
      }
      if (!pool) return;

      if (clientIds.size) {
        await pool.query('DELETE FROM routes WHERE client_id = ANY($1::uuid[])', [[...clientIds]]).catch(() => {});
      }
      const userIds = [owner?.id, runner?.id].filter((id): id is number => id !== undefined);
      if (userIds.length) await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
      await pool.end();
    });

    test('uploads a route with its initial run and points', async () => {
      const { owner } = getAccounts();
      const { upload, routeId, response } = await createRoute();

      assert.equal(response.body.clientId, upload.clientId);
      assert.equal(response.body.name, upload.name);
      assert.equal(response.body.durationMs, upload.durationMs);
      assert.equal(response.body.points.length, upload.points.length);

      assert.equal((await pool!.query('SELECT id FROM routes WHERE client_id = $1', [upload.clientId])).rowCount, 1);
      const runs = await pool!.query<{ id: number }>('SELECT id FROM runs WHERE route_id = $1', [routeId]);
      assert.equal(runs.rowCount, 1);
      assert.equal(
        (await pool!.query('SELECT id FROM run_points WHERE run_id = $1', [runs.rows[0].id])).rowCount,
        upload.points.length
      );
      assert.equal((await request(baseUrl, `/routes/${routeId}`, undefined, owner.token)).status, 200);
    });

    test('retries route uploads idempotently by clientId', async () => {
      const { owner } = getAccounts();
      const { upload, routeId } = await createRoute();

      const retry = await request(baseUrl, '/routes', upload, owner.token);
      assert.equal(retry.status, 200);
      assert.equal(retry.body.id, routeId);
      assert.equal((await pool!.query('SELECT id FROM routes WHERE client_id = $1', [upload.clientId])).rowCount, 1);
      assert.equal((await pool!.query('SELECT id FROM runs WHERE route_id = $1', [routeId])).rowCount, 1);
    });

    test('lists the owner’s routes and lets the owner fetch route details', async () => {
      const { owner } = getAccounts();
      const { routeId } = await createRoute();

      const mine = await request(baseUrl, '/routes/mine', undefined, owner.token);
      assert.equal(mine.status, 200);
      assert.ok(mine.body.routes.some((route: any) => route.id === routeId));

      const details = await request(baseUrl, `/routes/${routeId}`, undefined, owner.token);
      assert.equal(details.status, 200);
      assert.equal(details.body.id, routeId);
      assert.equal(details.body.points.length, 3);
    });

    test('keeps private routes hidden and unraceable to other users', async () => {
      const { runner } = getAccounts();
      const { upload, routeId } = await createRoute();

      assert.equal((await request(baseUrl, `/routes/${routeId}`, undefined, runner.token)).status, 404);
      const blockedRun = await request(
        baseUrl,
        `/routes/${routeId}/runs`,
        { durationMs: 8_000, startedAt: Date.now() - 20_000, points: pointsForDuration(upload, 8_000) },
        runner.token
      );
      assert.equal(blockedRun.status, 404);
      assert.equal((await pool!.query('SELECT id FROM runs WHERE route_id = $1', [routeId])).rowCount, 1);
    });

    test('records the owner’s race and updates their personal best and rank', async () => {
      const { owner } = getAccounts();
      const { upload, routeId } = await createRoute();

      const ownerRun = await request(
        baseUrl,
        `/routes/${routeId}/runs`,
        { durationMs: 9_000, startedAt: Date.now() - 20_000, points: pointsForDuration(upload, 9_000) },
        owner.token
      );
      assert.equal(ownerRun.status, 201);
      assert.equal(ownerRun.body.rank, 1);
      assert.equal(ownerRun.body.totalRunners, 1);
      assert.equal(ownerRun.body.bestMs, 9_000);
      assert.equal(ownerRun.body.isPersonalBest, true);

      const leaderboard = await request(baseUrl, `/routes/${routeId}/leaderboard`, undefined, owner.token);
      assert.equal(leaderboard.status, 200);
      assert.deepEqual(
        leaderboard.body.entries.map((entry: any) => [entry.rank, entry.durationMs]),
        [[1, 9_000]]
      );
    });

    test('allows another runner on a public route and ranks both users', async () => {
      const { owner, runner } = getAccounts();
      const { upload, routeId } = await createRoute();

      const visibility = await request(baseUrl, `/routes/${routeId}/visibility`, { visibility: 'public' }, owner.token);
      assert.equal(visibility.status, 200);
      assert.equal((await request(baseUrl, `/routes/${routeId}`, undefined, runner.token)).status, 200);

      const runnerRun = await request(
        baseUrl,
        `/routes/${routeId}/runs`,
        { durationMs: 8_000, startedAt: Date.now() - 15_000, points: pointsForDuration(upload, 8_000) },
        runner.token
      );
      assert.equal(runnerRun.status, 201);
      assert.equal(runnerRun.body.rank, 1);
      assert.equal(runnerRun.body.totalRunners, 2);
      assert.equal(runnerRun.body.bestMs, 8_000);
      assert.equal(runnerRun.body.isPersonalBest, true);

      const leaderboard = await request(baseUrl, `/routes/${routeId}/leaderboard`, undefined, owner.token);
      assert.equal(leaderboard.status, 200);
      assert.deepEqual(
        leaderboard.body.entries.map((entry: any) => [entry.username, entry.rank, entry.durationMs]),
        [
          [runner.username, 1, 8_000],
          [owner.username, 2, 10_000],
        ]
      );
    });

    test('allows only the owner to delete a route and removes its runs and points', async () => {
      const { owner, runner } = getAccounts();
      const { upload, routeId } = await createRoute();
      const extraRun = await request(
        baseUrl,
        `/routes/${routeId}/runs`,
        { durationMs: 9_000, startedAt: Date.now() - 20_000, points: pointsForDuration(upload, 9_000) },
        owner.token
      );
      assert.equal(extraRun.status, 201);

      const runIds = (await pool!.query<{ id: number }>('SELECT id FROM runs WHERE route_id = $1', [routeId])).rows.map(
        (row) => row.id
      );
      assert.equal(runIds.length, 2);
      const pointCount = (await pool!.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM run_points WHERE run_id = ANY($1::int[])',
        [runIds]
      )).rows[0].count;
      assert.equal(pointCount, 6);

      const blockedDelete = await request(baseUrl, `/routes/${routeId}/delete`, {}, runner.token);
      assert.equal(blockedDelete.status, 404);
      assert.equal((await pool!.query('SELECT id FROM routes WHERE id = $1', [routeId])).rowCount, 1);

      const deletion = await request(baseUrl, `/routes/${routeId}/delete`, {}, owner.token);
      assert.equal(deletion.status, 200);
      assert.deepEqual(deletion.body, { ok: true });
      assert.equal((await request(baseUrl, `/routes/${routeId}`, undefined, owner.token)).status, 404);
      assert.equal((await pool!.query('SELECT id FROM routes WHERE id = $1', [routeId])).rowCount, 0);
      assert.equal((await pool!.query('SELECT id FROM runs WHERE id = ANY($1::int[])', [runIds])).rowCount, 0);
      assert.equal((await pool!.query('SELECT id FROM run_points WHERE run_id = ANY($1::int[])', [runIds])).rowCount, 0);
    });
  }
);
