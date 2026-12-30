import { describe, expect, it } from 'vitest';

import {
  deserializeDivineState,
  deserializeSession,
  serializeDivineState,
  serializeSession,
  type DivineCommand,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { combatEnded, sideMilestone } from '../integration/fixtures.js';
import { RULES } from '../session/helpers.js';
import {
  abandon,
  after,
  CATALOG,
  command,
  completed,
  createWorld,
  demolished,
  granted,
  react,
  type World,
} from './helpers.js';

const SONG: DivineCommand = {
  type: 'make-offering',
  characterId: 'a',
  offeringId: 'song-for-sky',
};
const FORD: DivineCommand = {
  type: 'request-intervention',
  characterId: 'a',
  interventionId: 'ford',
};
const CLEAR: DivineCommand = {
  type: 'appease-wrath',
  characterId: 'a',
  appeasementId: 'clear-sky',
  wrathId: 'wrath:1',
};

/** Something of everything. */
function eventful(): World {
  const milestone = react(createWorld(), sideMilestone);
  const angry = after(abandon(react(milestone, combatEnded), 'sky'), 1);
  const sung = granted(command(angry, SONG));
  const cleared = granted(command(sung, CLEAR));
  return react(cleared, completed('war'));
}

const restore = ({ state, session }: World): World => {
  const restored = deserializeSession(jsonCopy(serializeSession(session)), RULES);
  return {
    session: restored,
    state: deserializeDivineState(jsonCopy(serializeDivineState(state)), restored, CATALOG),
  };
};

describe('saving', () => {
  it('restores the same state', () => {
    const world = eventful();
    expect(restore(world)).toEqual({ state: world.state, session: world.session });
  });

  it('continues with the same results', () => {
    const play = (world: World) => {
      const asked = granted(command(world, FORD));
      return react(asked, demolished('war'));
    };
    const world = eventful();
    expect(play(restore(world))).toEqual(play(world));
    expect(play(eventful())).toEqual(play(world));
    expect(granted(command(world, FORD)).state.random).not.toEqual(world.state.random);
  });

  it('does not answer again what was answered before', () => {
    const restored = restore(eventful());
    for (const event of [sideMilestone, combatEnded, demolished('sky'), completed('war')]) {
      const again = react(restored, event);
      expect(again.state).toBe(restored.state);
      expect(again.requests).toEqual([]);
    }
  });

  it.each<[string, (data: Record<string, unknown>) => unknown]>([
    ['nothing', () => null],
    ['another version', (data) => ({ ...data, version: 2 })],
    [
      'too much favor',
      (data) => ({
        ...data,
        patrons: { ...(data.patrons as object), a: { deityId: 'sky', favor: 101 } },
      }),
    ],
    [
      'an unknown god',
      (data) => ({
        ...data,
        patrons: { ...(data.patrons as object), a: { deityId: 'moon', favor: 1 } },
      }),
    ],
    ['a missing character', (data) => ({ ...data, patrons: { a: null } })],
    [
      'a temple that was demolished',
      (data) => ({ ...data, temple: { buildingId: 'sky-1', deityId: 'sky' } }),
    ],
    ['a wrath with a future cause', (data) => ({ ...data, nextCause: 1 })],
    [
      'a wrath that begins later',
      (data) => changeWrath(data, { duration: { clock: 'world', startedAt: 9, rounds: 1 } }),
    ],
    [
      'an endless wrath',
      (data) => changeWrath(data, { duration: { clock: 'world', startedAt: 0, rounds: null } }),
    ],
    ['a wrath without a demolition', (data) => changeWrath(data, { buildingId: 'other' })],
    ['an unknown part', (data) => changeWrath(data, { endedParts: ['costs'] })],
    [
      'the same wrath twice',
      (data) => ({ ...data, wraths: [...(data.wraths as []), ...(data.wraths as [])] }),
    ],
    [
      'a use of something unknown',
      (data) => ({
        ...data,
        uses: [{ characterId: 'a', kind: 'offering', definitionId: 'x', rounds: [0] }],
      }),
    ],
    ['a broken generator', (data) => ({ ...data, random: {} })],
  ])('rejects %s', (_, change) => {
    const { state, session } = eventful();
    const data = jsonCopy(serializeDivineState(state)) as Record<string, unknown>;
    expect(() => deserializeDivineState(data, session, CATALOG)).not.toThrow();
    expect(() => deserializeDivineState(change(data), session, CATALOG)).toThrow();
  });
});

function changeWrath(data: Record<string, unknown>, change: object) {
  const [wrath] = data.wraths as object[];
  return { ...data, wraths: [{ ...wrath, ...change }] };
}
