import {
  createCombatCatalog,
  createRandomStream,
  executeCombatCommand,
  rollDie,
  startCombat,
  type CombatAbilityDefinition,
  type CombatCommand,
  type CombatContext,
  type CombatDefinitions,
  type CombatEnemyDefinition,
  type CombatEvent,
  type CombatRefusal,
  type CombatRules,
  type CombatState,
  type CombatSuccess,
  type CombatTargeting,
  type CombatTransition,
  type EffectProvider,
  type GameSession,
  type HexCoordinate,
  type SessionRules,
  type SubjectEffects,
} from '../../src/index.js';
import { createTestArena, startCombatRequest } from '../integration/fixtures.js';
import { createTestSession, execute, done, RULES } from '../session/helpers.js';

/*
 * TEST FIXTURES with invented numbers. Characters are smiths: STR and smithing give +5, defense 8,
 * 13 health, no armor. They hold tongs, which are a weapon here.
 */

const near: CombatTargeting = {
  mode: 'participant',
  range: { minimum: 1, maximum: 1 },
  needsSight: true,
  area: { shape: 'single' },
  affects: { self: false, allies: false, enemies: true },
};
const far: CombatTargeting = { ...near, range: { minimum: 2, maximum: 4 } };
const onSelf: CombatTargeting = {
  ...near,
  mode: 'self',
  range: { minimum: 0, maximum: 0 },
  affects: { self: true, allies: false, enemies: false },
};
const automatic = { kind: 'automatic' } as const;
const melee = {
  kind: 'attack',
  attack: 'melee',
  attributeId: 'STR',
  skillId: 'smithing',
  modifier: 0,
} as const;
const ranged = { ...melee, attack: 'ranged', attributeId: 'DEX', skillId: null } as const;
const rounds = (count: number) => ({ clock: 'combat', rounds: count }) as const;
const D6 = { count: 1, sides: 6 } as const;

const ABILITIES: readonly CombatAbilityDefinition[] = [
  {
    id: 'pinch',
    name: 'Pinch',
    cost: { action: 1 },
    targeting: near,
    resolution: melee,
    damage: { dice: D6, attributeId: 'STR', type: 'physical' },
  },
  {
    id: 'throw',
    name: 'Throw',
    cost: { action: 1 },
    targeting: far,
    resolution: ranged,
    damage: { dice: D6, attributeId: null, type: 'physical' },
  },
  {
    id: 'spark',
    name: 'Spark',
    cost: { action: 1 },
    cooldownRounds: 2,
    targeting: { ...far, range: { minimum: 1, maximum: 3 } },
    resolution: automatic,
    damage: { dice: { count: 1, sides: 4 }, attributeId: null, type: 'fire' },
    effectsOnTarget: [{ definitionId: 'test-burning', duration: rounds(2) }],
  },
  {
    id: 'blast',
    name: 'Blast',
    cost: { action: 2 },
    usesPerCombat: 1,
    targeting: {
      ...far,
      mode: 'tile',
      range: { minimum: 0, maximum: 4 },
      area: { shape: 'radius', radius: 1 },
      affects: { self: true, allies: true, enemies: true },
    },
    resolution: automatic,
    damage: { dice: D6, attributeId: null, type: 'fire' },
  },
  {
    id: 'guard',
    name: 'Guard',
    cost: { action: 1 },
    targeting: onSelf,
    resolution: automatic,
    effectsOnActor: [{ definitionId: 'test-guarded', duration: rounds(1) }],
  },
  {
    id: 'sprint',
    name: 'Sprint',
    cost: { action: 1 },
    targeting: onSelf,
    resolution: automatic,
    grants: { movement: 2 },
  },
  {
    id: 'shove',
    name: 'Shove',
    cost: { action: 1 },
    targeting: near,
    resolution: automatic,
    displacement: { direction: 'away', distance: 2 },
  },
  {
    id: 'hook',
    name: 'Hook',
    cost: { action: 1 },
    targeting: far,
    resolution: automatic,
    displacement: { direction: 'toward', distance: 5 },
    removesFromTarget: ['test-guarded'],
  },
  {
    id: 'riddle',
    name: 'Riddle',
    cost: { action: 1 },
    targeting: { ...far, range: { minimum: 1, maximum: 4 } },
    resolution: {
      kind: 'check',
      skillId: 'lore',
      difficulty: 8,
      policy: {
        id: 'binary',
        criticalFailure: null,
        partialSuccess: null,
        criticalSuccess: null,
      },
      worksOn: ['success'],
    },
    effectsOnTarget: [{ definitionId: 'test-weakened', duration: rounds(2) }],
  },
  {
    id: 'mend',
    name: 'Mend',
    cost: { action: 1 },
    consumes: [{ itemId: 'wood', quantity: 1 }],
    targeting: {
      ...near,
      range: { minimum: 0, maximum: 1 },
      affects: { self: true, allies: true, enemies: false },
    },
    resolution: automatic,
    healing: { dice: D6, attributeId: null },
  },
  {
    id: 'rescue',
    name: 'Rescue',
    cost: { action: 1 },
    targeting: {
      ...near,
      affects: { self: false, allies: true, enemies: false },
      condition: 'downed',
    },
    resolution: automatic,
    stabilizes: true,
  },
  {
    id: 'wall',
    name: 'Wall',
    cost: { action: 1 },
    targeting: { ...far, mode: 'tile', range: { minimum: 1, maximum: 2 } },
    resolution: automatic,
    terrain: { terrainId: 'wall', traversable: false, movementCost: 1, rounds: 1 },
  },
  {
    id: 'topple',
    name: 'Topple',
    cost: { action: 1 },
    usesPerCombat: 1,
    targeting: {
      ...onSelf,
      area: { shape: 'radius', radius: 1 },
      affects: { self: false, allies: false, enemies: true },
    },
    resolution: automatic,
    damage: { dice: D6, attributeId: null, type: 'fire' },
  },
];

export const BANDIT: CombatEnemyDefinition = {
  id: 'test-bandit',
  name: 'Bandit',
  attributes: { STR: 7, DEX: 5, CON: 5, INT: 5, WIS: 5, CHA: 5 },
  skills: { smithing: 1 },
  maximumHealth: 12,
  defense: 9,
  armor: 1,
  movementModifier: 0,
  actionModifier: 0,
  initiativeModifier: 0,
  abilityIds: ['pinch', 'throw'],
  behavior: {
    approach: 'nearest',
    weights: { damage: 1, defeat: 5, effect: 2, healing: 1, friendlyFire: 2 },
  },
};

export const DEFINITIONS: CombatDefinitions = {
  abilities: ABILITIES,
  universalAbilityIds: ABILITIES.map(({ id }) => id).filter(
    (id) => !['pinch', 'spark', 'topple'].includes(id),
  ),
  equipment: [{ itemId: 'test-tongs', abilityIds: ['pinch'], damageTaken: { poison: 50 } }],
  techniques: [{ techniqueId: 'spark', abilityId: 'spark' }],
  enemies: [BANDIT],
  terrains: [
    { terrainId: 'wall', blocksSight: true },
    { terrainId: 'bush', cover: 3 },
    {
      terrainId: 'thorns',
      endsMovement: true,
      effectsOnEntering: [{ definitionId: 'test-burning', duration: rounds(1) }],
    },
  ],
  arenas: [
    {
      id: 'test-arena',
      tiles: [...createTestArena().tiles.values()],
      characterSpawns: [
        { q: -1, r: 0 },
        { q: -1, r: 1 },
        { q: -2, r: 0 },
        { q: -2, r: 1 },
      ],
      enemySpawns: [
        { q: 1, r: 0 },
        { q: 2, r: -1 },
        { q: 2, r: 0 },
      ],
      features: [{ id: 'brazier', coordinate: { q: 0, r: 0 }, abilityId: 'topple' }],
    },
  ],
  interactions: [
    {
      id: 'fire-on-oil',
      effectId: 'test-oiled',
      on: 'target',
      damageType: 'fire',
      damagePercent: 200,
      consumesEffect: true,
      effectsOnTarget: [{ definitionId: 'test-burning', duration: rounds(3) }],
    },
    { id: 'dazed', effectId: 'test-dazed', on: 'actor', attackModifier: -3 },
  ],
};

export const COMBAT_RULES: CombatRules = {
  turns: { movement: { id: 'test-move', points: 3 }, action: { id: 'test-act', points: 2 } },
  initiative: {
    policy: { id: 'test-initiative', dice: { count: 1, sides: 20 } },
    ties: 'characters-first',
  },
  attack: { sides: 20, missUpTo: 1, criticalFrom: 20, criticalDice: 2 },
  damage: {
    armorReduces: ['physical'],
    order: 'percentages-first',
    percentages: 'multiply',
    rounding: 'down',
    minimum: 1,
  },
  movement: { throughAllies: true, throughEnemies: false },
  sight: { blockedByParticipants: false },
  cover: ['ranged'],
  mutualDefeat: 'defeat',
};

const NO_EFFECTS: SubjectEffects = {
  condition: 'able',
  canAct: true,
  canMove: true,
  modifiers: [],
  definitionIds: [],
};

/** Effects by participant. For conditions, which the shared adapter does not have. */
export const effectsFrom =
  (table: Readonly<Record<string, Partial<SubjectEffects>>>): EffectProvider =>
  (subject) => ({
    ...NO_EFFECTS,
    ...table[subject.kind === 'character' ? subject.characterId : subject.participantId],
  });

export const contextWith = ({
  definitions = {},
  rules = {},
  session = RULES,
  effects = effectsFrom({}),
}: {
  readonly definitions?: Partial<CombatDefinitions>;
  readonly rules?: Partial<CombatRules>;
  readonly session?: SessionRules;
  readonly effects?: EffectProvider;
} = {}): CombatContext => ({
  catalog: createCombatCatalog({ ...DEFINITIONS, ...definitions }),
  rules: { ...COMBAT_RULES, ...rules },
  session,
  effects,
});
export const CONTEXT = contextWith();

/** `a` holds the tongs. */
export function armedSession(players?: readonly string[]): GameSession {
  let session = createTestSession(players);
  const [player] = session.ownership.playerIds;
  for (const command of [
    { type: 'begin-round' },
    { type: 'start-turn', characterId: 'a' },
    {
      type: 'equip-item',
      characterId: 'a',
      instanceId: 'tongs-1',
      equipmentSlot: 'secondary',
    },
  ] as const) {
    session = done(execute(session, command, player)).session;
  }
  return session;
}

export function ok(transition: CombatTransition): CombatSuccess {
  if (!transition.ok) throw new Error(`Refused: ${JSON.stringify(transition)}`);
  return transition;
}

export function refused(transition: CombatTransition): CombatRefusal['reason'] {
  if (transition.ok) throw new Error('Expected a refusal');
  return transition.reason;
}

export const begin = (context = CONTEXT, session = armedSession()): CombatSuccess =>
  ok(startCombat(session, startCombatRequest, context));

const ownerOf = ({ ownership }: GameSession, what: CombatCommand): string =>
  ('characterId' in what ? ownership.owners[what.characterId] : ownership.playerIds[0]) ?? '';

export type Both = Pick<CombatSuccess, 'session' | 'state'>;

export const command = (
  { session, state }: Both,
  what: CombatCommand,
  context = CONTEXT,
  playerId = ownerOf(session, what),
): CombatTransition =>
  executeCombatCommand(
    session,
    state,
    what,
    { playerId, expectedRevision: session.revision },
    context,
  );

/** The combat at the beginning of someone's turn, whatever initiative says. */
export function turnOf(participantId: string, from: Both = begin(), context = CONTEXT): Both {
  let both = from;
  for (let guard = 0; guard < 20; guard += 1) {
    const { phase } = both.state.turns;
    if (phase.status === 'between-rounds') {
      both = ok(command(both, { type: 'begin-round' }, context));
      continue;
    }
    const start = startOf(both, phase.participantId, context);
    if (phase.status === 'awaiting-turn' && phase.participantId === participantId) return start;
    both = endOf(start, phase.participantId, context);
  }
  throw new Error(`It is never the turn of ${participantId}`);
}

/** Characters by command. Enemies are passed over with the turn engine: they do nothing. */
function startOf(both: Both, participantId: string, context: CombatContext): Both {
  if (both.state.turns.phase.status === 'turn-active') return both;
  return ok(
    command(
      both,
      both.state.characterIds.includes(participantId)
        ? { type: 'start-turn', characterId: participantId }
        : { type: 'advance-enemy' },
      context,
    ),
  );
}

export function endOf(both: Both, participantId: string, context = CONTEXT): Both {
  if (both.state.characterIds.includes(participantId)) {
    return ok(command(both, { type: 'end-turn', characterId: participantId }, context));
  }
  // Nothing within reach and no way to move: the enemy ends its turn.
  const idle = {
    ...context,
    effects: (subject: Parameters<EffectProvider>[0]) => ({
      ...context.effects(subject),
      canAct: false,
      canMove: false,
    }),
  };
  return ok(command(both, { type: 'advance-enemy' }, idle));
}

export const place = (both: Both, positions: Readonly<Record<string, HexCoordinate>>): Both => ({
  ...both,
  state: { ...both.state, positions: { ...both.state.positions, ...positions } },
});

export const use = (
  both: Both,
  characterId: string,
  abilityId: string,
  target: HexCoordinate,
  context = CONTEXT,
): CombatTransition =>
  command(both, { type: 'use-ability', characterId, abilityId, target }, context);

export const eventsOf = <Type extends CombatEvent['type']>(
  { events }: CombatSuccess,
  type: Type,
): Extract<CombatEvent, { readonly type: Type }>[] =>
  events.filter(
    (event): event is Extract<CombatEvent, { readonly type: Type }> => event.type === type,
  );

export const budgetsOf = ({ turns: { phase } }: CombatState) =>
  phase.status === 'turn-active'
    ? [phase.budgets.movement.remaining, phase.budgets.action.remaining]
    : null;

export const healthOf = ({ session, state }: Both, id: string): number | undefined =>
  state.enemies.find(({ participantId }) => participantId === id)?.health ??
  session.party.characters.find((character) => character.id === id)?.currentHealth;

/** With a generator whose next dice are these, as `[sides, value]`. */
export function rolling(both: Both, ...dice: readonly (readonly [number, number])[]): Both {
  for (let attempt = 0; attempt < 100_000; attempt += 1) {
    const random = createRandomStream('dice', [String(attempt)]);
    const serialized = random.serialize();
    if (dice.every(([sides, value]) => rollDie(random, sides) === value)) {
      return { ...both, state: { ...both.state, random: serialized } };
    }
  }
  throw new Error('No such dice');
}
