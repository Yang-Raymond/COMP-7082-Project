import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';

type ApiResponse = { status: number; body: any };
type TestAccount = { id: number; username: string; email: string; password: string; token: string };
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
const routeNameA = `test-route-a-${unique}`;
const routeNameB = `test-route-b-${unique}`;
const password = 'test-password-123';

describe(
  'Account API',
  {
    concurrency: false,
    skip: testDatabaseUrl ? false : 'Set TEST_DATABASE_URL to a dedicated local database whose name ends in _test.',
  },
  () => {
    let app: TestApp;
    let pool: TestPool;
    let server: Server | undefined;
    let baseUrl = '';
    let accountA: TestAccount;
    let accountB: TestAccount;

    before(async () => {
      const databaseUrl = new URL(testDatabaseUrl!);
      assert.ok(
        ['localhost', '127.0.0.1', '::1', '[::1]'].includes(databaseUrl.hostname),
        'TEST_DATABASE_URL must point to a local database so tests cannot delete hosted accounts.'
      );
      assert.ok(
        decodeURIComponent(databaseUrl.pathname).endsWith('_test'),
        'TEST_DATABASE_URL database name must end in _test.'
      );

      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = testDatabaseUrl;
      process.env.DATABASE_SSL = 'false';
      process.env.JWT_SECRET = 'test-only-secret-for-account-api-tests';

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

      const emailA = `account-a-${unique}@example.test`;
      const emailB = `account-b-${unique}@example.test`;
      const usernameA = `a${unique}`;
      const usernameB = `b${unique}`;
      const signupA = await request(baseUrl, '/auth/signup', { username: usernameA, email: emailA, password });
      const signupB = await request(baseUrl, '/auth/signup', { username: usernameB, email: emailB, password });
      assert.equal(signupA.status, 201);
      assert.equal(signupB.status, 201);
      accountA = { id: signupA.body.user.id, username: usernameA, email: emailA, password, token: signupA.body.token };
      accountB = { id: signupB.body.user.id, username: usernameB, email: emailB, password, token: signupB.body.token };
    });

    after(async () => {
      if (server?.listening) {
        await new Promise<void>((resolveClose, rejectClose) => {
          server!.close((error) => (error ? rejectClose(error) : resolveClose()));
        });
      }
      if (pool!) {
        await pool.query('DELETE FROM routes WHERE name = ANY($1::text[])', [[routeNameA, routeNameB]]).catch(() => {});
        const userIds = [accountA?.id, accountB?.id].filter((id): id is number => id !== undefined);
        if (userIds.length) await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        await pool.end();
      }
    });

    // Ensures sign-up assigns distinct IDs and rejects duplicate usernames or email addresses.
    test('sign-up preserves unique user identities', async () => {
      assert.notEqual(accountA.id, accountB.id, 'separate users must receive separate database IDs');

      const duplicateUsername = await request(baseUrl, '/auth/signup', {
        username: accountA.username,
        email: `other-${unique}@example.test`,
        password,
      });
      assert.equal(duplicateUsername.status, 409);

      const duplicateEmail = await request(baseUrl, '/auth/signup', {
        username: `c${unique}`,
        email: accountA.email,
        password,
      });
      assert.equal(duplicateEmail.status, 409);
    });

    // Verifies valid and invalid passwords and confirms each token identifies its own account.
    test('login and /auth/me return the correct user', async () => {
      const login = await request(baseUrl, '/auth/login', { email: accountA.email, password: accountA.password });
      assert.equal(login.status, 200);
      assert.equal(login.body.user.id, accountA.id);

      const badLogin = await request(baseUrl, '/auth/login', { email: accountA.email, password: 'wrong-password' });
      assert.equal(badLogin.status, 401);

      const meA = await request(baseUrl, '/auth/me', undefined, login.body.token);
      const meB = await request(baseUrl, '/auth/me', undefined, accountB.token);
      assert.equal(meA.status, 200);
      assert.equal(meA.body.user.id, accountA.id);
      assert.equal(meB.status, 200);
      assert.equal(meB.body.user.id, accountB.id);
    });

    // Confirms deletion removes the selected account's data but leaves another user's data and session intact.
    test('account deletion is scoped to the authenticated user and cascades related data', async () => {
      const routeA = await pool.query<{ id: number }>(
        `INSERT INTO routes (creator_id, name, path, distance_m, area_key)
         VALUES ($1, $2, ST_GeogFromText('LINESTRING(-123.1000 49.2500, -123.1010 49.2510)'), 100, 'test')
         RETURNING id`,
        [accountA.id, routeNameA]
      );
      const routeB = await pool.query<{ id: number }>(
        `INSERT INTO routes (creator_id, name, path, distance_m, area_key)
         VALUES ($1, $2, ST_GeogFromText('LINESTRING(-123.2000 49.2500, -123.2010 49.2510)'), 100, 'test')
         RETURNING id`,
        [accountB.id, routeNameB]
      );
      const userARouteId = routeA.rows[0].id;
      const userBRouteId = routeB.rows[0].id;
      const runByA = await pool.query<{ id: number }>(
        `INSERT INTO runs (user_id, route_id, duration_ms, started_at)
         VALUES ($1, $2, 1000, now()) RETURNING id`,
        [accountA.id, userBRouteId]
      );
      const runByBOnARoute = await pool.query<{ id: number }>(
        `INSERT INTO runs (user_id, route_id, duration_ms, started_at)
         VALUES ($1, $2, 1000, now()) RETURNING id`,
        [accountB.id, userARouteId]
      );
      await pool.query(
        `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted')`,
        [accountA.id, accountB.id]
      );
      await pool.query(
        `INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES ($1, 'test-hash', now() + interval '1 hour')`,
        [accountA.id]
      );
      await pool.query(`INSERT INTO live_races (user_id, route_id) VALUES ($1, $2)`, [accountA.id, userBRouteId]);

      // A client-supplied ID must not redirect deletion to a different account.
      const deletion = await request(baseUrl, '/account/delete', { id: accountB.id }, accountA.token);
      assert.equal(deletion.status, 200);
      assert.deepEqual(deletion.body, { ok: true });

      assert.equal((await pool.query('SELECT id FROM users WHERE id = $1', [accountA.id])).rowCount, 0);
      assert.equal((await pool.query('SELECT id FROM users WHERE id = $1', [accountB.id])).rowCount, 1);
      assert.equal((await pool.query('SELECT id FROM routes WHERE id = $1', [userARouteId])).rowCount, 0);
      assert.equal((await pool.query('SELECT id FROM routes WHERE id = $1', [userBRouteId])).rowCount, 1);

      const deletedRuns = await pool.query(
        'SELECT id FROM runs WHERE id = ANY($1::int[])',
        [[runByA.rows[0].id, runByBOnARoute.rows[0].id]]
      );
      assert.equal(deletedRuns.rowCount, 0, 'the deleted user’s runs and runs on its deleted route should be removed');
      assert.equal((await pool.query('SELECT 1 FROM friendships WHERE requester_id = $1 OR addressee_id = $1', [accountA.id])).rowCount, 0);
      assert.equal((await pool.query('SELECT 1 FROM password_resets WHERE user_id = $1', [accountA.id])).rowCount, 0);
      assert.equal((await pool.query('SELECT 1 FROM live_races WHERE user_id = $1', [accountA.id])).rowCount, 0);

      const deletedLogin = await request(baseUrl, '/auth/login', { email: accountA.email, password: accountA.password });
      const stillSignedIn = await request(baseUrl, '/auth/me', undefined, accountB.token);
      assert.equal(deletedLogin.status, 401);
      assert.equal(stillSignedIn.status, 200);
      assert.equal(stillSignedIn.body.user.id, accountB.id);
    });
  }
);
