import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cumulativeDistances, ghostPositionAt, ghostProgressAt } from '../../../src/services/ghostCompare';
import type { RoutePoint } from '../../../src/types/route';

/**
 * Tests for where the ghost is, and how far along the route it is, at a given moment of its run.
 */

// Three points heading north along one line of longitude, reached at 0 s, 10 s and 30 s
const points: RoutePoint[] = [
  { lat: 49.0, lng: -123, t: 0 },
  { lat: 49.001, lng: -123, t: 10_000 },
  { lat: 49.003, lng: -123, t: 30_000 },
];
const cumulative = cumulativeDistances(points);

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('ghost position: null for an empty route', () => {
  assert.equal(ghostPositionAt([], 5_000), null);
});

test('ghost position: stays on the first point before the run starts', () => {
  assert.deepEqual(ghostPositionAt(points, -1), { lat: 49.0, lng: -123 });
  assert.deepEqual(ghostPositionAt(points, 0), { lat: 49.0, lng: -123 });
});

test('ghost position: stays on the last point once the run is over', () => {
  assert.deepEqual(ghostPositionAt(points, 30_000), { lat: 49.003, lng: -123 });
  assert.deepEqual(ghostPositionAt(points, 99_000), { lat: 49.003, lng: -123 });
});

test('ghost position: exactly on a recorded point', () => {
  const p = ghostPositionAt(points, 10_000)!;
  near(p.lat, 49.001);
  near(p.lng, -123);
});

test('ghost position: part way between two points', () => {
  near(ghostPositionAt(points, 5_000)!.lat, 49.0005); // half of the first segment
  near(ghostPositionAt(points, 15_000)!.lat, 49.0015); // a quarter of the second segment
});

test('ghost position: two points with the same time do not divide by zero', () => {
  const stalled: RoutePoint[] = [
    { lat: 1, lng: 1, t: 0 },
    { lat: 2, lng: 2, t: 10 },
    { lat: 3, lng: 3, t: 10 },
    { lat: 4, lng: 4, t: 20 },
  ];
  const p = ghostPositionAt(stalled, 10)!;
  assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng));
  near(p.lat, 3);
});

test('ghost progress: 0 for an empty route or one with no length', () => {
  assert.equal(ghostProgressAt([], [], 5_000), 0);
  const still: RoutePoint[] = [
    { lat: 1, lng: 1, t: 0 },
    { lat: 1, lng: 1, t: 10 },
  ];
  assert.equal(ghostProgressAt(still, cumulativeDistances(still), 5), 0);
});

test('ghost progress: 0 before the run and 1 after it', () => {
  assert.equal(ghostProgressAt(points, cumulative, 0), 0);
  assert.equal(ghostProgressAt(points, cumulative, 30_000), 1);
});

test('ghost progress: follows distance, not time', () => {
  // The first third of the distance takes the first 10 s; the rest takes 20 s
  near(ghostProgressAt(points, cumulative, 10_000), cumulative[1] / cumulative[2]);
  near(ghostProgressAt(points, cumulative, 5_000), cumulative[1] / 2 / cumulative[2]);
  near(ghostProgressAt(points, cumulative, 20_000), (cumulative[1] + (cumulative[2] - cumulative[1]) / 2) / cumulative[2]);
});

test('ghost progress: never goes backwards as time passes', () => {
  let last = 0;
  for (let t = 0; t <= 30_000; t += 500) {
    const now = ghostProgressAt(points, cumulative, t);
    assert.ok(now >= last);
    last = now;
  }
});
