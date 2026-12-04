import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appIdFor, mergeMyRoutes, serverIdOf } from '../../../src/services/myRoutes';
import type { SavedRoute } from '../../../src/types/route';

/**
 * Tests for putting together my routes from this phone and the server.
 */

function route(overrides: Partial<SavedRoute> = {}): SavedRoute {
  return { id: 'a', name: 'Route', createdAt: 1, points: [], distanceMeters: 1000, durationMs: 60_000, ...overrides };
}

const ids = (routes: SavedRoute[]) => routes.map((r) => r.id);

test('serverIdOf undoes appIdFor', () => {
  assert.equal(appIdFor('12'), 'server-12');
  assert.equal(serverIdOf(appIdFor('12')), '12');
});

test('serverIdOf leaves a phone id unchanged', () => {
  assert.equal(serverIdOf('local-abc'), 'local-abc');
});

test('keeps only the signed-in account\'s routes from the phone', () => {
  const phone = [route({ id: 'mine', ownerId: 1 }), route({ id: 'theirs', ownerId: 2 }), route({ id: 'nobody' })];
  assert.deepEqual(ids(mergeMyRoutes(phone, [], 1)), ['mine']);
});

test('adds published routes this phone does not have, marked as mine', () => {
  const merged = mergeMyRoutes([route({ id: 'mine', ownerId: 1 })], [route({ id: appIdFor('7') })], 1);
  assert.deepEqual(ids(merged), ['mine', 'server-7']);
  assert.equal(merged[1].ownerId, 1);
});

test('the phone copy wins when a route is in both lists', () => {
  const phone = [route({ id: 'mine', ownerId: 1, upload: { state: 'done', serverId: '7' } })];
  assert.deepEqual(ids(mergeMyRoutes(phone, [route({ id: appIdFor('7') })], 1)), ['mine']);
});

test('a route still uploading does not hide a published one', () => {
  const phone = [route({ id: 'mine', ownerId: 1, upload: { state: 'pending' } })];
  assert.deepEqual(ids(mergeMyRoutes(phone, [route({ id: appIdFor('7') })], 1)), ['mine', 'server-7']);
});

test('signed out: nothing from the phone is shown', () => {
  assert.deepEqual(mergeMyRoutes([route({ id: 'mine', ownerId: 1 })], [], undefined).length, 0);
});

test('signed out: a route with no owner is not shown either', () => {
  assert.deepEqual(mergeMyRoutes([route({ id: 'old' })], [], undefined).length, 0);
});
