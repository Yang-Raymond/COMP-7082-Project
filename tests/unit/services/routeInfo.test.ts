import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityOf, isOwnedBy, isPhoneOnly, isUploaded, uploadedServerId } from '../../../src/services/routeInfo';
import type { SavedRoute } from '../../../src/types/route';

/**
 * Tests for the questions the app asks about a saved route.
 */

function route(overrides: Partial<SavedRoute> = {}): SavedRoute {
  return { id: 'a', name: 'Route', createdAt: 1, points: [], distanceMeters: 1000, durationMs: 60_000, ...overrides };
}

const phoneOnly = route();
const pending = route({ upload: { state: 'pending' } });
const failed = route({ upload: { state: 'failed', error: 'Too few points.' } });
const done = route({ upload: { state: 'done', serverId: '7' } });

test('only a finished upload has a server id', () => {
  assert.equal(uploadedServerId(done), '7');
  for (const r of [phoneOnly, pending, failed]) assert.equal(uploadedServerId(r), null);
});

test('isUploaded is true only for a finished upload', () => {
  assert.deepEqual([phoneOnly, pending, failed, done].map(isUploaded), [false, false, false, true]);
});

test('isPhoneOnly is true only for a route never marked for upload', () => {
  assert.deepEqual([phoneOnly, pending, failed, done].map(isPhoneOnly), [true, false, false, false]);
});

test('isOwnedBy matches the owner', () => {
  assert.equal(isOwnedBy(route({ ownerId: 1 }), 1), true);
  assert.equal(isOwnedBy(route({ ownerId: 2 }), 1), false);
});

test('a route with no owner belongs to nobody, even when signed out', () => {
  assert.equal(isOwnedBy(route(), 1), false);
  assert.equal(isOwnedBy(route(), undefined), false);
});

test('a route with no activity is a run', () => {
  assert.equal(activityOf(route()), 'run');
  assert.equal(activityOf(route({ activity: 'bike' })), 'bike');
});
