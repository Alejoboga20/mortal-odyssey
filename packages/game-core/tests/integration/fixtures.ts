import {
  createHexBoard,
  hexesInRadius,
  isSameCause,
  parseIntegrationMessage,
  type ApplyEffectRequest,
  type BuildingCompletedEvent,
  type BuildingDemolishedEvent,
  type ChangeHealthRequest,
  type CharacterModifier,
  type CombatEndedEvent,
  type EffectProvider,
  type EffectSubject,
  type ItemEntry,
  type ModifierProvider,
  type QuestMilestoneEvent,
  type RemoveEffectsRequest,
  type RewardDelivery,
  type SkillCheckResult,
  type StartCombatRequest,
  type TraversalChange,
  BINARY_OUTCOME_POLICY,
  evaluateSkillCheck,
} from '../../src/index.js';

/*
 * TEST FIXTURES of the contracts between systems, so that each can be developed without the others.
 * Never exported by the package: nothing here is a placeholder for the real thing, and all names and
 * numbers are invented. See docs/planning/GAMEPLAY_WAVE_2_CONTRACTS.md#fixtures.
 */

/** What encounters send, and combat receives. */
export const startCombatRequest: StartCombatRequest = {
  type: 'start-combat',
  combatId: 'combat-1',
  cause: { system: 'encounters', id: 'test-ambush' },
  characterIds: ['a', 'b'],
  enemies: [
    { participantId: 'enemy-1', definitionId: 'test-bandit' },
    { participantId: 'enemy-2', definitionId: 'test-bandit' },
  ],
  arenaId: 'test-arena',
};

/** What combat publishes, and encounters receive. */
export const combatEnded: CombatEndedEvent = {
  type: 'combat-ended',
  combatId: startCombatRequest.combatId,
  cause: startCombatRequest.cause,
  outcome: 'victory',
  rounds: 3,
  characterIds: startCombatRequest.characterIds,
  defeatedEnemyIds: ['enemy-1', 'enemy-2'],
};

/** What construction publishes, and the divine system receives. */
export const templeCompleted: BuildingCompletedEvent = {
  type: 'building-completed',
  buildingId: 'temple-1',
  definitionId: 'test-temple-of-poseidon',
  place: { kind: 'settlement', siteId: 'test-temple-site' },
  level: 1,
};
export const templeDemolished: BuildingDemolishedEvent = {
  type: 'building-demolished',
  buildingId: templeCompleted.buildingId,
  definitionId: templeCompleted.definitionId,
  place: templeCompleted.place,
};

/** What quests publish. The divine system may receive it too. */
export const sideMilestone: QuestMilestoneEvent = {
  type: 'quest-milestone-reached',
  questId: 'test-lost-anchor',
  milestoneId: 'test-anchor-found',
  line: 'side',
  characterIds: ['a'],
};

/** What combat, encounters or the divine system send, and effects receive. */
export const applyEffect: ApplyEffectRequest = {
  type: 'apply-effect',
  effectId: 'effect-1',
  definitionId: 'test-weakened',
  subject: { kind: 'character', characterId: 'a' },
  cause: { system: 'divine', id: 'wrath-1' },
  duration: { clock: 'world', rounds: 2 },
};
export const removeEffects: RemoveEffectsRequest = {
  type: 'remove-effects',
  select: { by: 'cause', cause: applyEffect.cause },
  cause: { system: 'divine', id: 'appeasement-1' },
};

/** What effects send for periodic damage. */
export const burning: ChangeHealthRequest = {
  type: 'change-health',
  subject: applyEffect.subject,
  amount: -2,
  cause: { system: 'effects', id: 'test-burning' },
};

/** What the session reports about a reward. */
export const partialReward: RewardDelivery = {
  rewardId: 'test-reward',
  characterId: 'a',
  accepted: [{ kind: 'stack', itemId: 'wood', quantity: 20 }],
  remaining: [{ kind: 'stack', itemId: 'wood', quantity: 5 }],
  cacheId: 'reward:test-reward',
  drachmas: 0,
};

/** A check that was already resolved, for whoever turns outcomes into something. */
export const checkWithRoll = (naturalRoll: number): SkillCheckResult =>
  evaluateSkillCheck(
    {
      checkId: 'test-check',
      dice: { count: 1, sides: 20 },
      difficulty: 11,
      modifiers: [],
      policy: BINARY_OUTCOME_POLICY,
    },
    naturalRoll,
  );

export const materials: readonly ItemEntry[] = [
  { kind: 'stack', itemId: 'wood', quantity: 6 },
  { kind: 'stack', itemId: 'metal', quantity: 2 },
];

/** A small arena without obstacles. */
export const createTestArena = () =>
  createHexBoard(
    hexesInRadius({ q: 0, r: 0 }, 2).map((coordinate) => ({
      coordinate,
      terrainId: 'grass',
      elevation: 0,
      traversable: true,
      movementCost: 1,
    })),
  );

/** A change that the session would report. */
export const storm: TraversalChange = {
  changeId: 'storm-1',
  cause: applyEffect.cause,
  coordinates: [{ q: 1, r: 0 }],
  effect: { kind: 'block' },
  duration: { clock: 'world', startedAt: 0, rounds: 2 },
};

export interface TestEffects {
  readonly active: readonly ApplyEffectRequest[];
  /** What `rules.modifiersOf` of a session expects. */
  readonly modifiersOf: ModifierProvider;
  /** What combat reads. Everyone is always able, and nothing prevents acting. */
  readonly effectsOn: EffectProvider;
}

/**
 * TEST ADAPTER, not the effects system: it remembers requests and answers with modifiers from a
 * table. It has no time, stacking or immunity. Definitions that are not in the table throw.
 */
export function createTestEffects(
  table: Readonly<Record<string, readonly Omit<CharacterModifier, 'id' | 'source'>[]>>,
) {
  const active: ApplyEffectRequest[] = [];
  return {
    receive(request: ApplyEffectRequest | RemoveEffectsRequest): void {
      const checked = parseIntegrationMessage(request);
      if (checked.type === 'apply-effect') {
        if (!Object.hasOwn(table, checked.definitionId)) {
          throw new RangeError(`The test adapter does not know "${checked.definitionId}"`);
        }
        active.push(checked);
        return;
      }
      if (checked.type !== 'remove-effects') return;
      const { select } = checked;
      const isSelected = (effect: ApplyEffectRequest): boolean => {
        switch (select.by) {
          case 'effect':
            return effect.effectId === select.effectId;
          case 'cause':
            return isSameCause(effect.cause, select.cause);
          case 'definition':
            return (
              effect.definitionId === select.definitionId &&
              isSameSubject(effect.subject, select.subject)
            );
        }
      };
      active.splice(0, active.length, ...active.filter((effect) => !isSelected(effect)));
    },
    /** A snapshot, because projections must not change during a calculation. */
    project(): TestEffects {
      const effects = [...active];
      const on = (wanted: EffectSubject) =>
        effects.filter(({ subject }) => isSameSubject(subject, wanted));
      const modifiersOn = (subject: EffectSubject) =>
        on(subject).flatMap(({ effectId, definitionId }) =>
          (table[definitionId] ?? []).map((modifier, index) => ({
            ...modifier,
            id: `${effectId}:${index}`,
            source: 'status-effect' as const,
          })),
        );
      return {
        active: effects,
        modifiersOf: (characterId) => modifiersOn({ kind: 'character', characterId }),
        effectsOn: (subject) => ({
          condition: 'able',
          canAct: true,
          canMove: true,
          modifiers: modifiersOn(subject),
          definitionIds: on(subject).map(({ definitionId }) => definitionId),
        }),
      };
    },
  };
}

function isSameSubject(a: EffectSubject, b: EffectSubject): boolean {
  if (a.kind === 'character') return b.kind === 'character' && a.characterId === b.characterId;
  return b.kind === 'enemy' && a.combatId === b.combatId && a.participantId === b.participantId;
}
