import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterExploreRoutes, type ExploreFilter } from '../../../src/services/exploreFilter';
import type { SavedRoute } from '../../../src/types/route';

/**
 * Tests for which routes the Explore screen lists for a search and a set of filter chips.
 */

const ME = 1;

function route(overrides: Partial<SavedRoute> = {}): SavedRoute {
  return { id: 'a', name: 'Route', createdAt: 1, points: [], distanceMeters: 1000, durationMs: 60_000, ...overrides };
}

const mine = route({ id: 'mine', name: 'Morning loop', ownerId: ME, visibility: 'public' });
const friends = route({ id: 'server-1', name: 'Hill sprint', activity: 'bike', visibility: 'private' });
const strangers = route({ id: 'server-2', name: 'River path', visibility: 'public' });
const all = [mine, friends, strangers];
const info = {
  '1': { creator: 'raymond', byFriend: true },
  '2': { creator: 'jin', byFriend: false },
};

const none: ExploreFilter = { query: '', activity: null, audience: null, myId: ME, position: null };
const ids = (filter: Partial<ExploreFilter>) => filterExploreRoutes(all, info, { ...none, ...filter }).map((r) => r.id);

test('no filter: everything, in the order given', () => {
  assert.deepEqual(ids({}), ['mine', 'server-1', 'server-2']);
});

test('search matches the route name, ignoring case and outer spaces', () => {
  assert.deepEqual(ids({ query: '  HILL ' }), ['server-1']);
});

test('search matches the creator\'s username', () => {
  assert.deepEqual(ids({ query: 'jin' }), ['server-2']);
});

test('activity: a route with no activity counts as a run', () => {
  assert.deepEqual(ids({ activity: 'run' }), ['mine', 'server-2']);
  assert.deepEqual(ids({ activity: 'bike' }), ['server-1']);
});

test('Friends shows only routes made by friends', () => {
  assert.deepEqual(ids({ audience: 'friends' }), ['server-1']);
});

test('Public shows other people\'s public routes, not my own', () => {
  assert.deepEqual(ids({ audience: 'public' }), ['server-2']);
});

test('Mine shows only my routes', () => {
  assert.deepEqual(ids({ audience: 'mine' }), ['mine']);
});

test('activity and audience chips combine', () => {
  assert.deepEqual(ids({ audience: 'friends', activity: 'run' }), []);
});

test('a live location sorts closest first, with routes that have no points last', () => {
  const far = route({ id: 'far', points: [{ lat: 49.3, lng: -123, t: 0 }] });
  const near = route({ id: 'near', points: [{ lat: 49.01, lng: -123, t: 0 }] });
  const empty = route({ id: 'empty' });
  const sorted = filterExploreRoutes([empty, far, near], {}, { ...none, position: { lat: 49, lng: -123 } });
  assert.deepEqual(sorted.map((r) => r.id), ['near', 'far', 'empty']);
});
