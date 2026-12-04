import assert from 'node:assert/strict';
import { test } from 'node:test';
import { challengeOutcome } from '../../../src/services/challengeOutcome';
import type { FinishedParticipant } from '../../../src/types/challenge';

/**
 * Tests for working out whether I won, lost or tied a finished challenge.
 */

const me = (timeMs: number): FinishedParticipant => ({ username: 'me', timeMs, isMe: true });
const other = (username: string, timeMs: number): FinishedParticipant => ({ username, timeMs, isMe: false });

test('won: my time is the lowest, compared with the next fastest', () => {
  assert.deepEqual(challengeOutcome([other('a', 70_000), me(60_000), other('b', 65_000)]), {
    result: 'Won',
    mineMs: 60_000,
    otherMs: 65_000,
    deltaMs: -5_000,
  });
});

test('lost: compared with the fastest person', () => {
  assert.deepEqual(challengeOutcome([me(60_000), other('a', 50_000), other('b', 55_000)]), {
    result: 'Lost',
    mineMs: 60_000,
    otherMs: 50_000,
    deltaMs: 10_000,
  });
});

test('tied: I share the lowest time', () => {
  assert.equal(challengeOutcome([me(60_000), other('a', 60_000), other('b', 90_000)]).result, 'Tied');
});

test('the order of participants does not matter', () => {
  const a = challengeOutcome([me(60_000), other('a', 50_000)]);
  const b = challengeOutcome([other('a', 50_000), me(60_000)]);
  assert.deepEqual(a, b);
});

test('nobody else: a tie with myself', () => {
  assert.deepEqual(challengeOutcome([me(60_000)]), { result: 'Tied', mineMs: 60_000, otherMs: 60_000, deltaMs: 0 });
});

test('no entry for me: a tie at 0, never a win', () => {
  assert.deepEqual(challengeOutcome([other('a', 50_000), other('b', 55_000)]), { result: 'Tied', mineMs: 0, otherMs: 0, deltaMs: 0 });
});

test('no participants at all: a tie at 0', () => {
  assert.equal(challengeOutcome([]).result, 'Tied');
});
