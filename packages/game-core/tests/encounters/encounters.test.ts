import { describe, expect, it } from 'vitest';

import {
  announceEncounter,
  drawEncounter,
  executeEncounterCommand,
  handleEncounterEvent,
  inspectEncounter,
  revealTiles,
  suspendSession,
  updateEncounters,
  type CheckOutcome,
  type EncounterConsequence,
  type EncounterContent,
  type EncounterDefinition,
  type EncounterTableDefinition,
  type SubjectEffects,
} from '../../src/index.js';
import { combatEnded } from '../integration/fixtures.js';
import { createTestSession, done, stack, startedSession } from '../session/helpers.js';
import {
  after,
  alone,
  answer,
  check,
  choice,
  choose,
  combat,
  combatRequest,
  encounter,
  encounterOf,
  HERE,
  inWorld,
  later,
  obstacles,
  ok,
  outcome,
  refused,
  reward,
  rolled,
  start,
  typesOf,
  withRoll,
  type TestGame,
} from './helpers.js';

const FAR = { q: -4, r: 0 };
const one = (
  choices: Parameters<typeof encounter>[1],
  change: Partial<EncounterDefinition> = {},
): Partial<EncounterContent> => ({ encounters: [encounter('test', choices, change)] });
const simple = [choice('go', outcome('done'))];
const inspect = ({ state, session, context }: TestGame, encounterId = 'test', by = 'a') =>
  inspectEncounter(state, session, { encounterId, ...alone(by) }, context);

describe('discovery', () => {
  const at = (coordinate: typeof HERE, change: Partial<EncounterDefinition>) =>
    start(one(simple, change), {
      placements: [{ encounterId: 'test', definitionId: 'test', coordinate }],
    });

  it('follows the fog of the session', () => {
    const game = at(FAR, {});
    expect(encounterOf(game, 'test').status).toBe('undiscovered');
    expect(inspect(game)).toBeUndefined();
    expect(obstacles(choose(game, 'test', 'go'))).toEqual(['unknown-encounter']);

    const { session, events } = revealTiles(game.session, [FAR]);
    const [revealed] = events;
    if (!revealed) throw new Error('Nothing was revealed');
    const found = handleEncounterEvent(game.state, session, revealed, game.context);
    expect(found.events).toEqual([
      { type: 'encounter-discovered', encounterId: 'test', definitionId: 'test' },
    ]);
    expect(encounterOf(found, 'test').status).toBe('available');
    // Known, not visible.
    const visible = at(FAR, { discovery: { kind: 'tile', status: 'visible', conditions: [] } });
    expect(updateEncounters(visible.state, session, visible.context).events).toEqual([]);
  });

  it('can need someone to be close, and supplied conditions', () => {
    const discovery = (radius: number) =>
      ({ kind: 'presence', radius, conditions: [{ kind: 'fact', factId: 'rumour' }] }) as const;
    // `d` stands at -2,0.
    const game = at(FAR, { discovery: discovery(2) });
    expect(encounterOf(game, 'test').status).toBe('undiscovered');
    const { state, session, context } = inWorld(game, { facts: ['rumour'] });
    expect(encounterOf(updateEncounters(state, session, context), 'test').status).toBe('available');
    const farther = inWorld(at(FAR, { discovery: discovery(1) }), { facts: ['rumour'] });
    expect(updateEncounters(farther.state, farther.session, farther.context).events).toEqual([]);
  });

  it('can wait for an event of the world, once', () => {
    const { state, session, context } = at(HERE, { discovery: { kind: 'world-event' } });
    const announced = ok(announceEncounter(state, session, 'test', context));
    expect(typesOf(announced)).toEqual(['encounter-discovered']);
    const again = announceEncounter(announced.state, session, 'test', context);
    expect(refused(again).reason).toBe('encounter-already-known');
    expect(refused(announceEncounter(state, session, 'other', context)).reason).toBe(
      'unknown-encounter',
    );
  });
});

describe('choices', () => {
  const COST = {
    source: 'inventory',
    items: [{ itemId: 'wood', quantity: 3 }],
    drachmas: 4,
  } as const;

  it('charges points and material, and ends the encounter once', () => {
    const game = start(one([choice('go', outcome('done', [reward('ore', 2)]), { cost: COST })]));
    const result = ok(choose(game, 'test', 'go'));
    expect(typesOf(result)).toEqual([
      'action-points-spent',
      'cost-paid',
      'encounter-choice-made',
      'encounter-outcome',
      'reward-delivered',
      'encounter-ended',
    ]);
    expect(result.session.revision).toBe(game.session.revision + 1);
    expect(result.session.inventories.a).toMatchObject({ drachmas: 6 });
    expect(encounterOf(result, 'test')).toMatchObject({
      status: 'resolved',
      endings: [{ status: 'resolved', outcomeId: 'done' }],
      choices: [{ choiceId: 'go', characterId: 'a', outcomeId: 'done', repetition: 0 }],
      deliveries: [{ rewardId: 'test:0:ore', characterId: 'a', cacheId: null }],
    });
    // One wood is left, so the cost is in the way too.
    expect(obstacles(choose(after(game, result), 'test', 'go'))).toEqual(['not-open', 'session']);
    // The same command again was made for a session that no longer exists.
    const authority = { playerId: 'ana', expectedRevision: game.session.revision };
    const command = {
      type: 'choose-in-encounter',
      encounterId: 'test',
      choiceId: 'go',
      ...alone('a'),
    } as const;
    const { state, session } = result;
    const repeated = executeEncounterCommand(state, session, command, authority, game.context);
    expect(refused(repeated).reason).toBe('stale-command');
  });

  it('refuses without changing anything, and says everything that is in the way', () => {
    const game = start(
      one(
        [
          choice('go', check({ failure: outcome('no'), success: outcome('yes') }), {
            requirements: [
              { kind: 'skill', skillId: 'lore', minimum: 5 },
              { kind: 'building', definitionId: 'port', minimumLevel: 2 },
              { kind: 'items', holder: 'character', items: [{ itemId: 'wood', quantity: 4 }] },
              { kind: 'items', holder: 'storage', items: [{ itemId: 'wood', quantity: 1 }] },
            ],
            cost: { ...COST, drachmas: 11 },
          }),
        ],
        { participants: { minimum: 2, maximum: 4, maximumDistance: 1 } },
      ),
    );
    const before = JSON.stringify([game.state, game.session.random]);
    const refusal = refused(choose(game, 'test', 'go'));
    expect(refusal).toMatchObject({
      reason: 'choice-unavailable',
      obstacles: [
        { kind: 'participant-count' },
        { kind: 'requirement', requirement: { kind: 'skill' } },
        { kind: 'requirement', requirement: { kind: 'building' } },
        { kind: 'requirement', requirement: { holder: 'storage' } },
        { kind: 'session', refusal: { reason: 'inventory' } },
      ],
    });
    // The preview says the same.
    const view = inspect(game)?.choices[0];
    expect(view?.isAvailable).toBe(false);
    if (refusal.reason === 'choice-unavailable') expect(view?.obstacles).toEqual(refusal.obstacles);
    expect(JSON.stringify([game.state, game.session.random])).toBe(before);
  });

  it('asks the session about players, turns and points first', () => {
    const game = start(one(simple), { session: startedSession(['ana', 'ben']) });
    expect(obstacles(choose(game, 'test', 'go', alone('b')))).toEqual(['not-controlled-by-player']);
    expect(obstacles(choose(game, 'test', 'go', alone('c')))).toEqual(['not-current-participant']);
    expect(obstacles(choose(game, 'test', 'go', alone('x')))).toEqual(['unknown-character']);
    const expensive = start(one([choice('go', outcome('done'), { actionPoints: 3 })]));
    expect(obstacles(choose(expensive, 'test', 'go'))).toEqual(['insufficient-points']);
    const suspended = done(suspendSession(game.session, 'test')).session;
    expect(obstacles(choose({ ...game, session: suspended }, 'test', 'go'))).toEqual([
      'exploration-suspended',
    ]);
    expect(obstacles(choose(game, 'test', 'other'))).toEqual(['unknown-choice']);
  });

  it('needs whoever acts to be close enough', () => {
    const near = { q: -1, r: 0 };
    const placements = [{ encounterId: 'test', definitionId: 'test', coordinate: near }];
    const game = (radius: number) =>
      start(one(simple, { location: { kind: 'tile', radius, terrainIds: null } }), { placements });
    expect(obstacles(choose(game(0), 'test', 'go'))).toEqual(['too-far']);
    ok(choose(game(1), 'test', 'go'));
  });

  it('separates who acts, checks, receives and takes part', () => {
    const outcomes = {
      failure: outcome('no', [reward('ore', 1)]),
      success: outcome('yes', [reward('ore-too', 1)]),
    };
    const roles = {
      characterId: 'a',
      performerId: 'b',
      recipientId: 'c',
      participantIds: ['a', 'b', 'c'],
    };
    const game = start(one([choice('go', check(outcomes))]));
    const result = ok(choose(game, 'test', 'go', roles));
    expect(result.events.find(({ type }) => type === 'check-resolved')).toMatchObject({
      characterId: 'b',
    });
    expect(encounterOf(result, 'test').deliveries).toMatchObject([{ characterId: 'c' }]);
    expect(result.events[0]).toMatchObject({ type: 'action-points-spent', participantId: 'a' });

    const without = inWorld(game, { authorizedCharacterIds: ['b'] });
    expect(obstacles(choose(without, 'test', 'go', roles))).toEqual(['not-authorized']);
    const outsider = { ...roles, participantIds: ['a', 'b'] };
    expect(obstacles(choose(game, 'test', 'go', outsider))).toEqual(['not-participating']);
    const twice = { ...roles, participantIds: ['a', 'b', 'c', 'c'] };
    expect(() => choose(game, 'test', 'go', twice)).toThrow(RangeError);
  });

  it('can need the whole party, close together and able to act', () => {
    const everyone = { participantIds: ['a', 'b', 'c', 'd'] };
    const party = (maximumDistance: number | null) =>
      start(one(simple, { participants: { minimum: 4, maximum: 4, maximumDistance } }));
    expect(obstacles(choose(party(null), 'test', 'go'))).toEqual(['participant-count']);
    ok(choose(party(2), 'test', 'go', everyone));
    // `d` is two tiles away.
    expect(obstacles(choose(party(1), 'test', 'go', everyone))).toEqual(['participant-too-far']);

    const effects = (id: string, change: Partial<SubjectEffects>) =>
      inWorld(party(null), {
        effectsOn: (subject) => ({
          condition: 'able',
          canAct: true,
          canMove: true,
          modifiers: [],
          definitionIds: [],
          ...(subject.kind === 'character' && subject.characterId === id && change),
        }),
      });
    const downed = effects('d', { condition: 'downed' });
    expect(obstacles(choose(downed, 'test', 'go', everyone))).toEqual(['cannot-act']);
    // Someone else can still come along.
    ok(choose(effects('d', { canAct: false }), 'test', 'go', everyone));
    expect(obstacles(choose(effects('a', { canAct: false }), 'test', 'go', everyone))).toEqual([
      'cannot-act',
    ]);
  });

  it('counts attempts, and leads to other situations', () => {
    const again = { kind: 'stage', stageId: 'start' } as const;
    const game = start(
      one([], {
        stages: [
          {
            id: 'start',
            description: 'A closed door.',
            choices: [
              choice('push', outcome('stuck', [], again), { maximumAttempts: 1 }),
              choice('look', outcome('window', [], { kind: 'stage', stageId: 'inside' })),
            ],
          },
          {
            id: 'inside',
            description: 'A dark room.',
            choices: [choice('leave', outcome('gone'), { actionPoints: 0 })],
          },
        ],
      }),
    );
    expect(inspect(game)?.choices.map(({ attemptsLeft }) => attemptsLeft)).toEqual([1, null]);
    const pushed = after(game, ok(choose(game, 'test', 'push')));
    expect(encounterOf(pushed, 'test').status).toBe('in-progress');
    expect(obstacles(choose(pushed, 'test', 'push'))).toEqual(['no-attempts-left']);
    const inside = after(pushed, ok(choose(pushed, 'test', 'look')));
    expect(inspect(inside)).toMatchObject({
      situation: 'A dark room.',
      choices: [{ choiceId: 'leave' }],
    });
    expect(obstacles(choose(inside, 'test', 'look'))).toEqual(['unknown-choice']);
    expect(encounterOf(ok(choose(inside, 'test', 'leave')), 'test').status).toBe('resolved');
  });
});

describe('checks', () => {
  const FIVE = {
    'critical-failure': outcome('disaster', [], { kind: 'failed' }),
    failure: outcome('nothing', [], { kind: 'stage', stageId: 'start' }),
    'partial-success': outcome('some', [reward('some-ore', 1)]),
    success: outcome('all', [reward('all-ore', 2)]),
    'critical-success': outcome('more', [reward('more-ore', 3)]),
  };

  // Difficulty 11 and a modifier of -1.
  it.each<[number, CheckOutcome, string, string]>([
    [1, 'critical-failure', 'disaster', 'failed'],
    [8, 'failure', 'nothing', 'in-progress'],
    [9, 'partial-success', 'some', 'resolved'],
    [12, 'success', 'all', 'resolved'],
    [20, 'critical-success', 'more', 'resolved'],
  ])('a natural %i is a %s', (roll, checkOutcome, outcomeId, status) => {
    const game = withRoll(start(one([choice('go', check(FIVE))])), roll);
    const result = ok(choose(game, 'test', 'go'));
    expect(rolled(result)).toMatchObject({ naturalRoll: roll, outcome: checkOutcome });
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'encounter-choice-made', checkOutcome }),
    );
    expect(encounterOf(result, 'test')).toMatchObject({ status, choices: [{ outcomeId }] });
  });

  it('shows chances and modifiers without rolling or telling what outcomes mean', () => {
    const modifier = (id: string, value: number) =>
      ({ id, source: 'environment', label: id, value }) as const;
    const resolution = check(FIVE);
    if (resolution.kind !== 'check') throw new Error('Expected a check');
    const situation = [
      { modifier: modifier('light', 2), professionIds: null },
      { modifier: modifier('craft', 3), professionIds: ['smith'] },
      { modifier: modifier('letters', 9), professionIds: ['scribe'] },
    ];
    const game = start(
      one([
        choice(
          'go',
          { ...resolution, check: { ...resolution.check, situation } },
          { risks: ['The wall may fall.'] },
        ),
      ]),
    );
    const before = JSON.stringify(game.session.random);
    const view = inspect(game);
    expect(JSON.stringify(game.session.random)).toBe(before);
    const shown = view?.choices[0];
    expect(shown?.check?.specification).toMatchObject({ difficulty: 11 });
    expect(shown?.check?.specification.modifiers.map(({ value }) => value)).toEqual([-1, 0, 2, 3]);
    // Needs 7 or more.
    expect(shown?.check?.probabilities.fullSuccess).toBe(0.7);
    expect(shown?.risks).toEqual(['The wall may fall.']);
    const text = JSON.stringify(view);
    for (const { id, narrative } of Object.values(FIVE)) {
      expect(text).not.toContain(`"${id}"`);
      expect(text).not.toContain(narrative);
    }
    const { modifiers } = rolled(ok(choose(game, 'test', 'go')));
    expect(modifiers.entries).toEqual(shown?.check?.specification.modifiers);
  });

  it('makes sure before the roll that every outcome can be paid', () => {
    const pay = (policy: 'required' | 'available', wood: number): EncounterConsequence => ({
      kind: 'pay',
      policy,
      cost: { source: 'inventory', items: [{ itemId: 'wood', quantity: wood }], drachmas: 0 },
    });
    // `a` has 4 wood, and the choice itself costs 3.
    const game = (consequence: EncounterConsequence) =>
      start(
        one([
          choice('go', check({ failure: outcome('no', [consequence]), success: outcome('yes') }), {
            cost: { source: 'inventory', items: [{ itemId: 'wood', quantity: 3 }], drachmas: 0 },
          }),
        ]),
      );
    // Refused even if the roll would be a success.
    expect(obstacles(choose(withRoll(game(pay('required', 2)), 20), 'test', 'go'))).toEqual([
      'inventory',
    ]);
    const exact = ok(choose(withRoll(game(pay('required', 1)), 2), 'test', 'go'));
    expect(exact.events.filter(({ type }) => type === 'cost-paid')).toHaveLength(2);
    const available = ok(choose(withRoll(game(pay('available', 9)), 2), 'test', 'go'));
    expect(available.events.filter(({ type }) => type === 'cost-paid')).toMatchObject([
      { items: [stack('wood', 3)] },
      { items: [stack('wood', 1)] },
    ]);
  });
});

describe('consequences', () => {
  it('asks other systems, and does nothing itself of what it asks', () => {
    const area = { origin: 'encounter', coordinates: [{ q: 1, r: 0 }] } as const;
    const game = start(
      one([
        choice(
          'go',
          outcome('done', [
            { kind: 'change-health', to: 'performer', amount: -2 },
            {
              kind: 'apply-effect',
              definitionId: 'test-weakened',
              to: 'participants',
              duration: { clock: 'world', rounds: 2 },
            },
            { kind: 'remove-effect', definitionId: 'test-burning', to: 'actor' },
            { kind: 'change-traversal', area, effect: { kind: 'open' }, rounds: null },
            { kind: 'remove-own-effects' },
            { kind: 'end-own-traversal-changes' },
          ]),
          { actionPoints: 0 },
        ),
      ]),
    );
    const roles = { performerId: 'b', participantIds: ['a', 'b'] };
    const result = ok(choose(game, 'test', 'go', roles));
    const cause = { system: 'encounters', id: 'test' };
    const effect = {
      type: 'apply-effect',
      definitionId: 'test-weakened',
      cause,
      duration: { clock: 'world', rounds: 2 },
    };
    expect(result.requests).toEqual([
      {
        type: 'change-health',
        subject: { kind: 'character', characterId: 'b' },
        amount: -2,
        cause,
      },
      { ...effect, effectId: 'test:1:1', subject: { kind: 'character', characterId: 'a' } },
      { ...effect, effectId: 'test:1:2', subject: { kind: 'character', characterId: 'b' } },
      {
        type: 'remove-effects',
        select: {
          by: 'definition',
          definitionId: 'test-burning',
          subject: { kind: 'character', characterId: 'a' },
        },
        cause,
      },
      {
        type: 'change-traversal',
        changeId: 'test:1:3',
        cause,
        coordinates: [{ q: 1, r: 0 }],
        effect: { kind: 'open' },
        rounds: null,
      },
      { type: 'remove-effects', select: { by: 'cause', cause }, cause },
      { type: 'end-traversal-changes', cause },
    ]);
    expect(result.session).toEqual({ ...game.session, revision: game.session.revision + 1 });
  });

  it('reveals tiles, which can lead to another discovery in the same step', () => {
    const game = start(
      {
        encounters: [
          encounter('map', [
            choice(
              'read',
              outcome('read-it', [
                { kind: 'reveal-tiles', area: { origin: 'board', coordinates: [FAR] } },
                { kind: 'unlock-encounter', definitionId: 'secret' },
              ]),
            ),
          ]),
          encounter('cave', simple),
          encounter('secret', simple, { discovery: { kind: 'unlocked' } }),
        ],
      },
      {
        placements: [
          { encounterId: 'map', definitionId: 'map', coordinate: HERE },
          { encounterId: 'cave', definitionId: 'cave', coordinate: FAR },
          { encounterId: 'secret', definitionId: 'secret', coordinate: HERE },
        ],
      },
    );
    const result = ok(choose(game, 'map', 'read'));
    expect(typesOf(result).slice(-4)).toEqual([
      'tiles-discovered',
      'encounter-discovered',
      'encounter-ended',
      'encounter-discovered',
    ]);
    expect(result.state.encounters.map(({ status }) => status)).toEqual([
      'resolved',
      'available',
      'available',
    ]);
  });
});

describe('rewards', () => {
  it('leaves what does not fit on the tile, and remembers how much', () => {
    const wood = { itemId: 'wood', quantity: 25 };
    const items = { id: 'pile-of-wood', recipient: 'chosen', items: [wood], drachmas: 3 } as const;
    const game = start(one([choice('go', outcome('done', [{ kind: 'reward', reward: items }]))]));
    const result = ok(choose(game, 'test', 'go'));
    const [delivery] = encounterOf(result, 'test').deliveries;
    // 4 of 20 were carried before.
    expect(delivery).toEqual({
      rewardId: 'test:0:pile-of-wood',
      characterId: 'a',
      accepted: [stack('wood', 16)],
      remaining: [stack('wood', 9)],
      cacheId: 'reward:test:0:pile-of-wood',
      drachmas: 3,
    });
    expect(result.session.caches.at(-1)).toEqual({
      id: delivery?.cacheId,
      position: HERE,
      items: [stack('wood', 9)],
    });
    expect(result.events).toContainEqual({ type: 'reward-delivered', ...delivery });
  });

  it('gives everyone their own, with individual items', () => {
    const items = [{ itemId: 'test-belt', quantity: 2 }];
    const each = { id: 'belts', recipient: 'each-participant', items, drachmas: 0 } as const;
    const game = start(one([choice('go', outcome('done', [{ kind: 'reward', reward: each }]))]));
    const result = ok(choose(game, 'test', 'go', { participantIds: ['a', 'b'] }));
    expect(encounterOf(result, 'test').deliveries.map(({ accepted }) => accepted)).toMatchObject(
      ['a', 'b'].map((id) =>
        [1, 2].map((index) => ({ instanceId: `test:0:belts:${id}:test-belt:${index}` })),
      ),
    );
  });

  it('cannot be earned again by repeating a choice', () => {
    const again = { kind: 'stage', stageId: 'start' } as const;
    const game = start(
      one([
        choice('search', outcome('found', [reward('ore', 1)], again)),
        choice('leave', outcome('gone')),
      ]),
    );
    const first = ok(choose(game, 'test', 'search'));
    const second = ok(choose(after(game, first), 'test', 'search'));
    expect(typesOf(first)).toContain('reward-delivered');
    expect(typesOf(second)).not.toContain('reward-delivered');
    expect(second.session.inventories).toEqual(first.session.inventories);
  });
});

describe('combat', () => {
  const attack = outcome('attack', [], { kind: 'combat', combatId: 'brawl' });
  const ambush = () =>
    start(
      one([choice('fight', attack, { actionPoints: 0 })], {
        combats: [combat('brawl', { victory: outcome('won', [reward('loot', 2)]) })],
      }),
    );
  const roles = { recipientId: 'b', participantIds: ['a', 'b'] };

  it('asks for it and waits', () => {
    const game = ambush();
    const result = ok(choose(game, 'test', 'fight', roles));
    expect(result.requests).toEqual([
      {
        type: 'start-combat',
        combatId: 'test:1',
        cause: { system: 'encounters', id: 'test' },
        characterIds: ['a', 'b'],
        enemies: [
          { participantId: 'test:1:enemy-1', definitionId: 'test-bandit' },
          { participantId: 'test:1:enemy-2', definitionId: 'test-bandit' },
        ],
        arenaId: 'test-arena',
      },
    ]);
    // Suspending exploration is up to the coordinator.
    expect(result.session.turns.context).toBe('exploration');
    expect(encounterOf(result, 'test')).toMatchObject({
      status: 'awaiting-combat',
      combat: { combatId: 'test:1', definitionId: 'brawl', recipientId: 'b' },
    });
    const waiting = after(game, result);
    expect(inspect(waiting)?.choices).toEqual([]);
    expect(obstacles(choose(waiting, 'test', 'fight'))).toEqual(['not-open']);
  });

  it('delivers the loot once, whatever is repeated', () => {
    const game = ambush();
    const asked = ok(choose(game, 'test', 'fight', roles));
    const { context } = game;
    const event = answer(combatRequest(asked), 'victory');
    const won = ok(handleEncounterEvent(asked.state, asked.session, event, context));
    expect(encounterOf(won, 'test')).toMatchObject({
      status: 'resolved',
      combat: null,
      deliveries: [{ characterId: 'b', accepted: [stack('metal', 2)] }],
    });
    // Reactions are not commands.
    expect(won.session.revision).toBe(asked.session.revision);

    const unrelated = [
      { ...event, combatId: 'test:2' },
      { ...event, cause: { system: 'encounters', id: 'other' } } as const,
      { ...event, cause: { system: 'divine', id: 'test' } } as const,
      combatEnded,
    ];
    for (const other of unrelated) {
      const ignored = handleEncounterEvent(asked.state, asked.session, other, context);
      expect(ignored.state).toBe(asked.state);
      expect(ignored.session).toBe(asked.session);
    }
    const repeated = handleEncounterEvent(won.state, won.session, event, context);
    expect(repeated).toMatchObject({ events: [], requests: [] });
    expect(repeated.state).toBe(won.state);
  });

  it('has other results for a defeat and a withdrawal, after which it can be tried again', () => {
    const game = ambush();
    const asked = ok(choose(game, 'test', 'fight', roles));
    const request = combatRequest(asked);
    const end = (result: 'defeat' | 'withdrawal') =>
      ok(handleEncounterEvent(asked.state, asked.session, answer(request, result), game.context));
    expect(encounterOf(end('defeat'), 'test')).toMatchObject({ status: 'failed', deliveries: [] });
    const left = end('withdrawal');
    expect(encounterOf(left, 'test').status).toBe('in-progress');
    const second = ok(choose(after(game, left), 'test', 'fight', roles));
    expect(combatRequest(second).combatId).not.toBe(request.combatId);
    // The answer to the first does not count for the second.
    const late = answer(request, 'victory');
    expect(handleEncounterEvent(second.state, second.session, late, game.context).state).toBe(
      second.state,
    );
  });
});

describe('time', () => {
  const deadline = {
    rounds: 2,
    consequences: [{ kind: 'change-health', to: 'party', amount: -1 }],
  } as const;

  it('expires exactly when the rounds are over', () => {
    const game = start(one(simple, { deadline }));
    expect(inspect(game)?.remainingRounds).toBe(2);
    const early = later(game, 1);
    const { state, context } = game;
    expect(handleEncounterEvent(state, early.game.session, early.event, context).events).toEqual(
      [],
    );
    const late = later(game, 2);
    // Also if the event has not arrived yet.
    expect(obstacles(choose(late.game, 'test', 'go'))).toEqual(['expired']);
    const expired = ok(handleEncounterEvent(state, late.game.session, late.event, context));
    expect(expired.requests).toHaveLength(4);
    expect(expired.events).toMatchObject([{ type: 'encounter-ended', status: 'expired' }]);
    const again = handleEncounterEvent(expired.state, expired.session, late.event, context);
    expect(again).toMatchObject({ events: [], requests: [] });
  });

  it('does not interrupt a combat', () => {
    const fight = outcome('attack', [], { kind: 'combat', combatId: 'brawl' });
    const game = start(one([choice('fight', fight)], { deadline, combats: [combat('brawl')] }));
    const asked = ok(choose(game, 'test', 'fight'));
    const { game: late, event } = later(after(game, asked), 5);
    const { state, session, context } = late;
    expect(handleEncounterEvent(state, session, event, context).state).toBe(state);
    const won = answer(combatRequest(asked), 'victory');
    expect(encounterOf(handleEncounterEvent(state, session, won, context), 'test').status).toBe(
      'resolved',
    );
    // A withdrawal leaves it open, and then the time is over.
    const left = answer(combatRequest(asked), 'withdrawal');
    expect(encounterOf(handleEncounterEvent(state, session, left, context), 'test').status).toBe(
      'expired',
    );
  });

  it('ignores the clock of a combat', () => {
    const { game } = later(start(one(simple, { deadline })), 9);
    const event = { type: 'clock-advanced', clock: 'combat', from: 0, to: 9, reason: 'x' } as const;
    expect(handleEncounterEvent(game.state, game.session, event, game.context).state).toBe(
      game.state,
    );
  });

  it('repeats only as often as allowed, each time with its own reward', () => {
    let game = start(
      one([choice('go', outcome('done', [reward('ore', 1)]), { actionPoints: 0 })], {
        repeatability: { maximum: 2, afterRounds: 3 },
      }),
    );
    const wait = (rounds: number) => {
      const { game: next, event } = later(game, rounds);
      const { state, session, context } = next;
      const result = handleEncounterEvent(state, session, event, context);
      game = after(next, result);
      return typesOf(result);
    };
    game = after(game, ok(choose(game, 'test', 'go')));
    expect(wait(2)).toEqual([]);
    expect(wait(1)).toEqual(['encounter-reopened']);
    game = after(game, ok(choose(game, 'test', 'go')));
    expect(wait(100)).toEqual([]);
    expect(encounterOf(game, 'test')).toMatchObject({
      status: 'resolved',
      deliveries: [{ rewardId: 'test:0:ore' }, { rewardId: 'test:1:ore' }],
    });
  });
});

describe('tables', () => {
  const table = (change: Partial<EncounterTableDefinition> = {}): EncounterTableDefinition => ({
    id: 'road',
    maximumEncounters: 3,
    nothingWeight: 0,
    entries: [
      { definitionId: 'wolf', weight: 1, maximum: 2, conditions: [] },
      { definitionId: 'merchant', weight: 1, maximum: 9, conditions: [] },
    ],
    ...change,
  });
  const content = (change?: Partial<EncounterTableDefinition>): Partial<EncounterContent> => ({
    encounters: ['wolf', 'merchant'].map((id) =>
      encounter(id, [choice(`go-${id}`, outcome(`done-${id}`))], {
        discovery: { kind: 'unlocked' },
      }),
    ),
    tables: [table(change)],
  });
  const draw = ({ state, session, context }: TestGame) =>
    drawEncounter(state, session, { tableId: 'road', coordinate: HERE }, context);

  it('is finite, deterministic, and leaves the dice of the session alone', () => {
    const play = () => {
      let game = start(content(), { placements: [] });
      const { random } = game.session;
      for (let count = 0; count < 3; count++) game = after(game, ok(draw(game)));
      expect(refused(draw(game)).reason).toBe('no-encounter-left');
      expect(game.session.random).toEqual(random);
      return game.state;
    };
    const state = play();
    expect(play()).toEqual(state);
    expect(state.encounters.map(({ encounterId }) => encounterId)).toEqual([
      'road:1',
      'road:2',
      'road:3',
    ]);
    expect(state.encounters.every(({ status }) => status === 'available')).toBe(true);
    expect(
      state.encounters.filter(({ definitionId }) => definitionId === 'wolf').length,
    ).toBeLessThanOrEqual(2);
  });

  it('can draw nothing, and only draws what fits', () => {
    const quiet = start(content({ nothingWeight: 1_000_000 }), { placements: [] });
    const nothing = ok(draw(quiet));
    expect(nothing.events).toEqual([
      { type: 'encounter-table-drawn', tableId: 'road', found: false },
    ]);
    expect(nothing.state.random).not.toEqual(quiet.state.random);
    expect(nothing.state.encounters).toEqual([]);

    const conditions = [{ kind: 'fact', factId: 'night' }] as const;
    const never = start(
      content({
        entries: [
          { definitionId: 'wolf', weight: 1, maximum: 1, conditions },
          { definitionId: 'merchant', weight: 1, maximum: 1, conditions },
        ],
      }),
      { placements: [] },
    );
    expect(refused(draw(never)).reason).toBe('no-encounter-left');
    ok(draw(inWorld(never, { facts: ['night'] })));
  });
});

it('never changes what it receives', () => {
  const freeze = (value: unknown): void => {
    if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  };
  const game = start(one(simple), { session: createTestSession() });
  freeze(game.state);
  freeze(game.session);
  expect(obstacles(choose(game, 'test', 'go'))).toEqual(['no-round-in-progress']);
  const started = start(one([choice('go', outcome('done', [reward('ore', 1)]))]));
  freeze(started.state);
  freeze(started.session);
  ok(choose(started, 'test', 'go'));
});
