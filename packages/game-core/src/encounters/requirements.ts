import { explorationStatus, hexDistance } from '../board/index.js';
import { getPartyCharacter, skillModifiers, type CharacterId } from '../characters/index.js';
import { countItem, type ItemHolder } from '../inventory/index.js';
import { characterStatistics, type GameSession } from '../session/index.js';
import type { EncounterCondition, EncounterRequirement } from './definitions.js';
import { invalid } from './reader.js';
import type { EncounterContext, EncounterState } from './types.js';

/** Internal. What requirements are compared with. */
export interface RequirementSubject {
  readonly state: EncounterState;
  readonly session: GameSession;
  readonly context: EncounterContext;
  /** Only for choices. The catalog makes sure that nothing else asks for them. */
  readonly characterId?: CharacterId;
  readonly performerId?: CharacterId;
}

/** Internal. */
export const isRequirementMet = (
  requirement: EncounterRequirement,
  subject: RequirementSubject,
): boolean =>
  requirement.kind === 'any'
    ? requirement.of.some((condition) => isConditionMet(condition, subject))
    : isConditionMet(requirement, subject);

/** Internal. */
export const areRequirementsMet = (
  requirements: readonly EncounterRequirement[],
  subject: RequirementSubject,
): boolean => requirements.every((requirement) => isRequirementMet(requirement, subject));

function isConditionMet(condition: EncounterCondition, subject: RequirementSubject): boolean {
  const { state, session, context } = subject;
  switch (condition.kind) {
    case 'encounter': {
      const { definitionId, outcomeIds, count } = condition;
      const endings = state.encounters
        .filter((encounter) => encounter.definitionId === definitionId)
        .flatMap((encounter) => encounter.endings)
        .filter(({ status, outcomeId }) =>
          outcomeIds === null
            ? status === 'resolved'
            : outcomeId !== null && outcomeIds.includes(outcomeId),
        );
      return endings.length >= count;
    }
    case 'quest':
      return state.quests.some(
        ({ questId, status }) => questId === condition.questId && status === condition.status,
      );
    case 'objective':
      return state.quests.some(
        ({ questId, objectives }) =>
          questId === condition.questId &&
          objectives.some(
            ({ objectiveId, status }) =>
              objectiveId === condition.objectiveId && status === condition.status,
          ),
      );
    case 'building':
      return context.world.buildings.some(
        ({ definitionId, level }) =>
          definitionId === condition.definitionId && level >= condition.minimumLevel,
      );
    case 'items': {
      const holders = holdersOf(condition.holder, subject);
      return condition.items.every(
        ({ itemId, quantity }) =>
          holders.reduce((total, holder) => total + countItem(holder, itemId), 0) >= quantity,
      );
    }
    case 'characters-near': {
      const { coordinate, radius, minimum } = condition;
      const near = Object.values(session.positions).filter(
        (position) => hexDistance(position, coordinate) <= radius,
      );
      return near.length >= minimum;
    }
    case 'tile-known':
      return explorationStatus(session.exploration, condition.coordinate) !== 'unknown';
    case 'skill': {
      const performerId = subject.performerId ?? invalid('nobody makes the check');
      const statistics = characterStatistics(session, performerId, context.rules);
      const { characters } = context.rules;
      const { skillValue } = skillModifiers(characters, statistics, condition.skillId);
      return skillValue >= condition.minimum;
    }
    case 'fact':
      return context.world.facts.includes(condition.factId);
  }
}

function holdersOf(
  holder: 'character' | 'party' | 'storage',
  { session, characterId }: RequirementSubject,
): readonly ItemHolder[] {
  if (holder === 'storage') return [session.storage];
  if (holder === 'party') return Object.values(session.inventories);
  const { id } = getPartyCharacter(session.party, characterId ?? invalid('nobody acts'));
  const inventory = session.inventories[id];
  return inventory ? [inventory] : [];
}
