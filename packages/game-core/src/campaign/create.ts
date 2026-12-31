import { combatEffectIds } from '../combat/index.js';
import { createConstructionState } from '../construction/index.js';
import { createDivineState, type DivineSetup } from '../divine/index.js';
import { createEffectsState } from '../effects/index.js';
import { createEncounters, type EncounterPlacement } from '../encounters/index.js';
import { conditionsOf, consequencesOf } from '../encounters/structure.js';
import { createGameSession, type SessionSetup } from '../session/index.js';
import { CampaignTransaction } from './transaction.js';
import type { CampaignRules, CampaignState, CampaignSuccess } from './types.js';

/** What a campaign begins with. */
export interface CampaignSetup {
  readonly session: SessionSetup;
  readonly encounters: readonly EncounterPlacement[];
  /** Whoever is left out has no patron. A settlement cannot begin with a temple yet. */
  readonly patrons?: NonNullable<DivineSetup['patrons']>;
}

/**
 * A campaign before its first round, with what is known from the start.
 *
 * @throws RangeError when the setup is invalid or the contents of the systems do not fit together.
 */
export function createCampaign(setup: CampaignSetup, rules: CampaignRules): CampaignSuccess {
  checkCampaignRules(rules);
  const session = createGameSession(setup.session, rules.session);
  const campaign: CampaignState = {
    session,
    combat: null,
    construction: createConstructionState(session.seed),
    encounters: createEncounters(session, setup.encounters, rules.encounters.catalog),
    effects: createEffectsState(),
    divine: createDivineState(session, rules.divine, {
      ...(setup.patrons && { patrons: setup.patrons }),
    }),
    proposals: [],
    proposalCount: 0,
  };
  const transaction = new CampaignTransaction(campaign, rules);
  transaction.updateEncounters();
  const result = transaction.finish();
  if (!result.ok) throw new RangeError(`The campaign cannot begin: ${result.reason}`);
  return result;
}

/**
 * Compares the contents of the systems with each other. Every catalog checks itself, but none knows
 * the others, so a wrong name would only be found in the middle of a game.
 *
 * Temples that a god has and nobody can build are not a mistake: that god has no temple yet.
 *
 * @throws RangeError with everything that is missing.
 */
export function checkCampaignRules(rules: CampaignRules): void {
  const { combat, construction, encounters, effects, divine, policies, sanctuaries } = rules;
  const missing = new Set<string>();
  const expect = (isKnown: boolean, what: string) => {
    if (!isKnown) missing.add(what);
  };
  const effect = (id: string, of: string) => {
    expect(effects.effects.has(id), `effect "${id}" of ${of}`);
  };

  for (const id of combatEffectIds(combat.catalog)) effect(id, 'combat');
  for (const id of divine.effectDefinitionIds) effect(id, 'the gods');
  const plans = [
    ...construction.catalog.recipes.values(),
    ...[...construction.catalog.buildings.values()].flatMap(({ levels }) => levels),
  ];
  for (const { outcomes } of plans) {
    for (const { effects: caused = [] } of Object.values(outcomes)) {
      for (const { definitionId } of caused) effect(definitionId, 'construction');
    }
  }

  const { catalog } = encounters;
  const consequences = [
    ...[...catalog.encounters.values()].flatMap(consequencesOf),
    ...[...catalog.quests.values()].flatMap(({ onSuccess, onFailure }) => [
      ...onSuccess,
      ...onFailure,
    ]),
  ];
  for (const each of consequences) {
    if (each.kind === 'apply-effect' || each.kind === 'remove-effect') {
      effect(each.definitionId, 'encounters');
    }
  }
  for (const condition of conditionsOf(catalog)) {
    if (condition.kind !== 'building') continue;
    const { definitionId } = condition;
    expect(construction.catalog.buildings.has(definitionId), `building "${definitionId}"`);
  }
  for (const { id, combats, participants } of catalog.encounters.values()) {
    for (const { arenaId, enemyDefinitionIds } of combats) {
      const arena = combat.catalog.arenas.get(arenaId);
      expect(arena !== undefined, `arena "${arenaId}" of "${id}"`);
      for (const enemyId of enemyDefinitionIds) {
        expect(combat.catalog.enemies.has(enemyId), `enemy "${enemyId}" of "${id}"`);
      }
      if (!arena) continue;
      expect(
        arena.characterSpawns.length >= participants.maximum &&
          arena.enemySpawns.length >= enemyDefinitionIds.length,
        `enough places in arena "${arenaId}" for "${id}"`,
      );
    }
  }

  const { stabilization } = policies.recovery;
  for (const { id, stabilizes } of combat.catalog.abilities.values()) {
    if (!stabilizes) continue;
    const procedureId = Object.hasOwn(stabilization, id) ? stabilization[id] : undefined;
    expect(
      procedureId !== undefined && effects.procedures.has(procedureId),
      `recovery procedure for "${id}"`,
    );
  }
  for (const { deityId } of sanctuaries) {
    expect(divine.deities.has(deityId), `god "${deityId}" of a sanctuary`);
  }
  const { worldRoundsPerCombat, recovery } = policies;
  for (const [name, value] of Object.entries({ worldRoundsPerCombat, reach: recovery.reach })) {
    expect(Number.isSafeInteger(value) && value >= 0, `a valid number for "${name}"`);
  }
  if (missing.size > 0) {
    throw new RangeError(`The content does not fit together. Missing: ${[...missing].join(', ')}`);
  }
}
