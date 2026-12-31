import { describe, expect, it } from 'vitest';

import {
  passWorldRounds,
  raisePartyLevel,
  relocateCharacter,
  setSessionEligibility,
  suspendSession,
  worldClock,
} from '../../src/index.js';
import { createTestSession, done, execute, RULES } from './helpers.js';

const without = (...ids: string[]) =>
  ['a', 'b', 'c', 'd'].map((participantId) => ({
    participantId,
    eligible: !ids.includes(participantId),
  }));

describe('setSessionEligibility', () => {
  it('ends the turn of whoever cannot go on', () => {
    const { session: begun } = done(execute(createTestSession(), { type: 'begin-round' }));
    const { session } = done(execute(begun, { type: 'start-turn', characterId: 'a' }));
    const { session: after, events } = done(setSessionEligibility(session, without('a')));
    expect(events.map(({ type }) => type)).toEqual(['eligibility-changed', 'turn-ended']);
    expect(after.turns).toMatchObject({ phase: { status: 'awaiting-turn', participantId: 'b' } });
  });

  it('changes nothing twice, and nothing while exploration is on hold', () => {
    const { session } = done(setSessionEligibility(createTestSession(), without('b')));
    expect(done(setSessionEligibility(session, without('b'))).events).toEqual([]);
    const { session: suspended } = done(suspendSession(session, 'combat'));
    expect(setSessionEligibility(suspended, without())).toMatchObject({ ok: false });
  });
});

describe('raisePartyLevel', () => {
  it('counts a milestone once and stops at the highest level', () => {
    const { session, events } = raisePartyLevel(createTestSession(), 'first', RULES);
    expect(events).toEqual([{ type: 'party-level-raised', milestoneId: 'first', level: 2 }]);
    expect(raisePartyLevel(session, 'first', RULES).session).toBe(session);
    let last = session;
    for (let step = 0; step < 20; step++) {
      ({ session: last } = raisePartyLevel(last, `more-${step}`, RULES));
    }
    expect(raisePartyLevel(last, 'one-too-many', RULES)).toMatchObject({
      session: last,
      events: [],
    });
  });
});

describe('relocateCharacter', () => {
  it('needs no way, no turn and no points', () => {
    const session = createTestSession();
    const destination = { q: 0, r: 0 };
    const change = { characterId: 'd', destination, reason: 'test' };
    const result = relocateCharacter(session, change, RULES);
    expect(result.session.positions.d).toEqual(destination);
    expect(result.session.turns).toBe(session.turns);
    expect(result.events).toEqual([
      {
        type: 'character-relocated',
        characterId: 'd',
        from: { q: -2, r: 0 },
        to: destination,
        reason: 'test',
      },
    ]);
    expect(relocateCharacter(result.session, change, RULES).events).toEqual([]);
  });
});

describe('passWorldRounds', () => {
  it('moves the clock without a round of exploration', () => {
    const { session, events } = done(passWorldRounds(createTestSession(), 2, 'rest'));
    expect(worldClock(session).elapsedRounds).toBe(2);
    expect(events).toMatchObject([{ type: 'clock-advanced', from: 0, to: 2, reason: 'rest' }]);
    const { session: suspended } = done(suspendSession(session, 'combat'));
    expect(passWorldRounds(suspended, 1, 'rest').ok).toBe(false);
  });
});
