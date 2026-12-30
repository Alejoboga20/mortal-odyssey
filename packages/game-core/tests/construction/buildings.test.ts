import { describe, expect, it } from 'vitest';

import {
  allowConstructionReattempt,
  applySessionRequest,
  changeTraversal,
  constructionFacilities,
  countItem,
  currentBoard,
  getHexTile,
  inspectBuilding,
  type GameSession,
  type IntegrationRequest,
} from '../../src/index.js';
import { PILE, RIVER, RULES, stack } from '../session/helpers.js';
import {
  begin,
  build,
  buildInField,
  cancel,
  CONTEXT,
  continueWork,
  craft,
  demolish,
  deposited,
  give,
  lifecycle,
  nextRound,
  ran,
  refused,
  rolling,
  ROLLS,
  run,
  TEST_RULES,
  upgrade,
  withBuilt,
} from './helpers.js';

const { catalog } = TEST_RULES;
const hill = { kind: 'settlement', siteId: 'hill' } as const;
const woodOf = ({ session }: { readonly session: GameSession }) => {
  const { a } = session.inventories;
  return a ? countItem(a, 'wood') : 0;
};

describe('building in the settlement', () => {
  it('publishes the completion once, and then provides its functions', () => {
    const result = ran(rolling(begin(), ROLLS.success), build('forge', 'hill'));
    const building = {
      buildingId: 'building-1',
      definitionId: 'forge',
      place: hill,
      level: 1,
    };
    expect(lifecycle(result.events)).toEqual([{ type: 'building-completed', ...building }]);
    expect(result.requests).toEqual([]);
    expect(inspectBuilding(result.state, 'building-1', catalog)).toMatchObject({
      building,
      capabilities: ['forge'],
      assetId: 'test-forge',
      nextLevel: null,
      upgrade: null,
    });
    expect(run(nextRound(result), craft('forged')).ok).toBe(true);
    expect(inspectBuilding(result.state, 'building-2', catalog)).toBeNull();
  });

  it('only lets characters at the settlement use it', () => {
    const { state, session } = withBuilt(begin(), build('forge', 'hill'));
    const at = (id: string) => [
      ...constructionFacilities(state, session, id, TEST_RULES, { facilities: ['altar'] }),
    ];
    expect(at('b')).toEqual(['altar', 'forge']);
    expect(at('d')).toEqual(['altar']);
  });

  it('takes several sessions, and keeps the place meanwhile', () => {
    const started = ran(begin(), build('slow-forge', 'hill'));
    expect(lifecycle(started.events)).toEqual([]);
    expect(started.state.buildings).toEqual([]);
    expect(refused(started, build('forge', 'hill')).reason).toBe('place-occupied');
    const done = ran(rolling(started, ROLLS.success), continueWork('project-1'));
    expect(lifecycle(done.events)).toHaveLength(1);
    expect(woodOf(done)).toBe(16);
  });

  it('is only partly done after a partial success, and does not pay again', () => {
    const partial = ran(rolling(begin(), ROLLS['partial-success']), build('forge', 'hill'));
    expect(lifecycle(partial.events)).toEqual([]);
    expect(partial.state.projects).toMatchObject([{ sessions: 0, attempts: 1 }]);
    const done = ran(rolling(partial, ROLLS.success), continueWork('project-1'));
    expect(lifecycle(done.events)).toHaveLength(1);
    expect(woodOf(done)).toBe(16);
    const checks = [partial, done].flatMap(({ events }) =>
      events.flatMap((event) => (event.type === 'check-resolved' ? [event.result.checkId] : [])),
    );
    expect(checks).toEqual(['project-1:1', 'project-1:2']);
  });

  it('tells how to recover from a failure, and can rule out this attempt here', () => {
    const failed = ran(rolling(begin(), 1), build('forge', 'hill'));
    expect(lifecycle(failed.events)).toEqual([]);
    expect(failed.events.at(-1)).toMatchObject({
      type: 'construction-resolved',
      outcome: 'critical-failure',
      result: { kind: 'end', reattempt: false },
      essential: false,
      recoveryIds: ['test-other-quarry'],
    });
    const later = nextRound(failed);
    expect(refused(later, build('forge', 'hill')).reason).toBe('reattempt-blocked');
    expect(run(later, build('forge', 'square')).ok).toBe(true);
    const [block] = later.state.blocked;
    if (!block) throw new Error('Expected a block');
    const state = allowConstructionReattempt(later.state, block);
    expect(run({ ...later, state }, build('forge', 'hill')).ok).toBe(true);
  });

  it('frees the place when it fails or is canceled, and returns what is configured', () => {
    const failed = ran(rolling(begin(), ROLLS.failure), build('forge', 'hill'));
    expect(woodOf(failed)).toBe(17);
    const again = ran(failed, build('slow-forge', 'hill'));
    const canceled = ran(again, cancel('project-2'));
    expect(canceled.events.at(0)).toMatchObject({ type: 'construction-canceled' });
    expect(lifecycle(canceled.events)).toEqual([]);
    expect(woodOf(canceled)).toBe(15);
    expect(run(nextRound(canceled), build('forge', 'hill')).ok).toBe(true);
  });

  it('can be paid from the storage', () => {
    const game = rolling(deposited(begin()), ROLLS['critical-success']);
    const command = build('forge', 'hill', 'storage');
    expect(refused(game, command).reason).toBe('storage-not-approved');
    const done = ran(game, command, { storageSpendingApproved: true });
    expect(countItem(done.session.storage, 'wood')).toBe(16);
    // What is saved goes to the character who saved it.
    expect(woodOf(done)).toBe(2);
  });

  it.each([
    ['unknown-building', build('palace', 'hill')],
    ['unknown-site', build('forge', 'moon')],
    ['unsuitable-place', build('forge', 'edge')],
    ['wrong-placement', build('bridge', 'hill')],
    ['wrong-placement', buildInField('forge')],
    ['unknown-building', upgrade('building-1')],
    ['unknown-building', demolish('building-1')],
    ['unknown-project', cancel('project-1')],
  ])('refuses with %s', (reason, command) => {
    expect(refused(begin(), command).reason).toBe(reason);
  });

  it('needs a character at the settlement', () => {
    const { state, session } = begin();
    const away = { ...session, positions: { ...session.positions, a: PILE } };
    expect(refused({ state, session: away }, build('forge', 'hill')).reason).toBe(
      'not-at-settlement',
    );
  });
});

describe('upgrades', () => {
  const wall = () => withBuilt(begin(), build('wall', 'edge'));

  it('complete the same building at a higher level', () => {
    const game = withBuilt(wall(), build('forge', 'hill'));
    const started = rolling(game, ROLLS.success);
    const { state, events } = ran(started, upgrade('building-1'));
    expect(lifecycle(events)).toEqual([
      {
        type: 'building-completed',
        buildingId: 'building-1',
        definitionId: 'wall',
        place: { kind: 'settlement', siteId: 'edge' },
        level: 2,
      },
    ]);
    expect(state.buildings).toHaveLength(2);
    expect(inspectBuilding(state, 'building-1', catalog)?.capabilities).toEqual(['wall', 'gate']);
    const after = nextRound({ ...started, state });
    expect(refused(after, upgrade('building-1')).reason).toBe('no-further-level');
  });

  it('keep the level when they fail, and need their facilities', () => {
    expect(refused(wall(), upgrade('building-1')).reason).toBe('missing-facilities');
    const context = { facilities: ['forge'] };
    const failed = ran(rolling(wall(), ROLLS.failure), upgrade('building-1'), context);
    expect(lifecycle(failed.events)).toEqual([]);
    expect(failed.state.buildings).toMatchObject([{ level: 1 }]);
  });

  it('run one at a time, and prevent demolition', () => {
    const context = { facilities: ['forge'], approvedDemolitionId: 'building-1' };
    const partial = ran(rolling(wall(), ROLLS['partial-success']), upgrade('building-1'), context);
    expect(inspectBuilding(partial.state, 'building-1', catalog)).toMatchObject({
      capabilities: ['wall'],
      upgrade: { projectId: 'project-2' },
    });
    expect(refused(partial, upgrade('building-1'), context).reason).toBe('project-in-progress');
    expect(refused(partial, demolish('building-1'), context).reason).toBe('project-in-progress');
  });
});

describe('demolition', () => {
  it('needs an approval of this building, and is published once', () => {
    const game = withBuilt(begin(), build('forge', 'hill'));
    const command = demolish('building-1');
    expect(refused(game, command).reason).toBe('demolition-not-approved');
    expect(refused(game, command, { approvedDemolitionId: 'building-2' }).reason).toBe(
      'demolition-not-approved',
    );
    const context = { approvedDemolitionId: 'building-1' };
    const done = ran(game, command, context);
    expect(lifecycle(done.events)).toEqual([
      {
        type: 'building-demolished',
        buildingId: 'building-1',
        definitionId: 'forge',
        place: hill,
      },
    ]);
    expect(refused(done, command, context).reason).toBe('unknown-building');
    expect(refused(done, craft('forged')).reason).toBe('missing-facilities');
  });

  it('is up to the definition', () => {
    const game = withBuilt(begin(), build('monument', 'hill'));
    const context = { approvedDemolitionId: 'building-1' };
    expect(refused(game, demolish('building-1'), context).reason).toBe('not-demolishable');
  });
});

describe('the temple', () => {
  it('is the only one, also while it is being built', () => {
    const partial = ran(
      rolling(begin(), ROLLS['partial-success']),
      build('temple-of-zeus', 'hill'),
    );
    expect(refused(partial, build('temple-of-ares', 'square')).reason).toBe('temple-exists');
    const game = withBuilt(begin(), build('temple-of-zeus', 'hill'));
    expect(refused(game, build('temple-of-ares', 'square')).reason).toBe('temple-exists');
    expect(refused(game, build('temple-of-zeus', 'square')).reason).toBe('temple-exists');
  });

  it('gives way to another one after its demolition, as another building', () => {
    const game = withBuilt(begin(), build('temple-of-zeus', 'hill'));
    const demolished = ran(game, demolish('building-1'), { approvedDemolitionId: 'building-1' });
    const { events } = ran(rolling(demolished, ROLLS.success), build('temple-of-ares', 'hill'));
    expect(lifecycle(events)).toMatchObject([
      { type: 'building-completed', buildingId: 'building-2', definitionId: 'temple-of-ares' },
    ]);
  });
});

describe('structures in the field', () => {
  const apply = (session: GameSession, requests: readonly IntegrationRequest[]) =>
    requests.reduce((current, request) => {
      if (request.type !== 'change-traversal' && request.type !== 'end-traversal-changes') {
        throw new Error('Unexpected request');
      }
      return applySessionRequest(current, request, RULES).session;
    }, session);
  const isOpen = (session: GameSession) =>
    getHexTile(currentBoard(session), RIVER)?.traversable === true;

  it('a bridge asks to open its tile, and changes nothing itself', () => {
    const { session, requests, events } = ran(
      rolling(begin(), ROLLS.success),
      buildInField('bridge'),
    );
    expect(requests).toEqual([
      {
        type: 'change-traversal',
        changeId: 'construction:building-1:1',
        cause: { system: 'construction', id: 'building-1' },
        coordinates: [RIVER],
        effect: { kind: 'open' },
        rounds: null,
      },
    ]);
    expect(lifecycle(events)).toMatchObject([{ place: { kind: 'field', coordinate: RIVER } }]);
    expect(isOpen(session)).toBe(false);
    const opened = apply(session, requests);
    expect(isOpen(opened)).toBe(true);

    const stormy = changeTraversal(opened, {
      changeId: 'storm',
      cause: { system: 'divine', id: 'storm' },
      coordinates: [RIVER],
      effect: { kind: 'block' },
      rounds: 1,
    }).session;
    expect(isOpen(stormy)).toBe(false);
  });

  it('a failed bridge asks for nothing', () => {
    const failed = ran(rolling(begin(), ROLLS.failure), buildInField('bridge'));
    expect(failed.requests).toEqual([]);
  });

  it('demolition ends its change', () => {
    const built = ran(rolling(begin(), ROLLS.success), buildInField('bridge'));
    const game = nextRound({ ...built, session: apply(built.session, built.requests) });
    const { session, requests } = ran(game, demolish('building-1'), {
      approvedDemolitionId: 'building-1',
    });
    expect(isOpen(apply(session, requests))).toBe(false);
  });

  it('an upgrade replaces the change of the level before', () => {
    const at = { q: 0, r: 1 };
    const built = ran(rolling(begin(), ROLLS.success), buildInField('dam', at));
    const game = { ...built, session: apply(built.session, built.requests) };
    const { session, requests } = ran(rolling(game, ROLLS.success), upgrade('building-1'));
    expect(requests.map(({ type }) => type)).toEqual(['end-traversal-changes', 'change-traversal']);
    expect(apply(session, requests).traversalChanges).toMatchObject([
      { changeId: 'construction:building-1:2', effect: { kind: 'cost', amount: 2 } },
    ]);
  });

  it('a camp is used in reach', () => {
    const { state, session } = withBuilt(begin(), buildInField('camp', PILE));
    const at = (id: string) => constructionFacilities(state, session, id, TEST_RULES, CONTEXT).size;
    // `c` is one tile away at the settlement, and `d` on the other side of it.
    expect([at('c'), at('d')]).toEqual([1, 1]);
    const near = { ...TEST_RULES, fieldReach: 0 };
    expect(constructionFacilities(state, session, 'c', near, CONTEXT).size).toBe(0);
  });

  it.each([
    ['tile-not-on-board', buildInField('bridge', { q: 9, r: 0 })],
    ['tile-not-discovered', buildInField('bridge', { q: 1, r: 3 })],
    ['unsuitable-place', buildInField('bridge', PILE)],
    ['unsuitable-place', buildInField('camp', { q: 0, r: 0 })],
    ['out-of-reach', buildInField('camp', { q: -3, r: 0 })],
    ['storage-not-available', { ...buildInField('bridge'), source: 'storage' } as const],
  ])('refuses with %s', (reason, command) => {
    expect(refused(begin(), command, { storageSpendingApproved: true }).reason).toBe(reason);
  });

  it('rejects a malformed place', () => {
    const { session } = begin();
    const command = buildInField('bridge', { q: 0.5, r: 0 });
    expect(() => run({ ...begin(), session: give(session, [stack('stone', 1)]) }, command)).toThrow(
      RangeError,
    );
  });
});
