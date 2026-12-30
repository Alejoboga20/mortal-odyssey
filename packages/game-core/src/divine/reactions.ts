import type { CharacterId } from '../characters/index.js';
import {
  isSameCause,
  type BuildingCompletedEvent,
  type BuildingDemolishedEvent,
  type CombatEndedEvent,
  type IntegrationEvent,
  type QuestMilestoneEvent,
} from '../integration/index.js';
import type { GameSession, SessionEvent } from '../session/index.js';
import type { DivineCatalog } from './catalog.js';
import { getDeity } from './catalog.js';
import type { DeityId, DivineReward } from './definitions.js';
import { addFavor, patronOf, takeCause, unchanged } from './state.js';
import type { DivineEvent, DivineState, DivineSuccess, TempleAllegiance } from './types.js';
import { readId, readInteger } from './validation.js';
import { activeWraths, endWrathParts, forgetExpiredWraths, startWrath } from './wrath.js';

/**
 * What the gods do about something that happened. Pass every event of the other systems and of the
 * session: those that mean nothing here change nothing. An event that was answered before is not
 * answered again.
 *
 * @throws RangeError when the event contradicts the state, such as a second temple.
 */
export function reactToDivineEvent(
  state: DivineState,
  session: GameSession,
  event: IntegrationEvent | SessionEvent,
  catalog: DivineCatalog,
): DivineSuccess {
  switch (event.type) {
    case 'building-completed':
      return dedicateTemple(state, session, event, catalog);
    case 'building-demolished':
      return abandonTemple(state, session, event, catalog);
    case 'quest-milestone-reached':
      return reachMilestone(state, session, event, catalog);
    case 'combat-ended':
      return endCombat(state, session, event, catalog);
    case 'clock-advanced':
      return event.clock === 'world'
        ? forgetExpiredWraths(state, session)
        : unchanged(session, state);
    default:
      return unchanged(session, state);
  }
}

/**
 * Changes the favor of one character for a decision in the story, for which there is no event between
 * systems. Nothing happens when the god is not their patron, or the same `changeId` was used before.
 */
export function changeFavor(
  state: DivineState,
  session: GameSession,
  {
    changeId,
    characterId,
    deityId,
    amount,
  }: {
    /** Of the decision. Stable, never random. */
    readonly changeId: string;
    readonly characterId: CharacterId;
    readonly deityId: DeityId;
    readonly amount: number;
  },
  catalog: DivineCatalog,
): DivineSuccess {
  readId(changeId, 'favor change');
  readInteger(amount, 'favor change');
  getDeity(catalog, deityId);
  const patronage = patronOf(state, characterId);
  const { processed } = state;
  if (processed.favorChangeIds.includes(changeId)) return unchanged(session, state);
  const remembered: DivineState = {
    ...state,
    processed: { ...processed, favorChangeIds: [...processed.favorChangeIds, changeId] },
  };
  if (patronage?.deityId !== deityId) return unchanged(session, remembered);
  const changed = addFavor(remembered, catalog, characterId, amount, `change:${changeId}`);
  return { ...unchanged(session, changed.state), events: changed.events };
}

function dedicateTemple(
  state: DivineState,
  session: GameSession,
  { buildingId, definitionId, place }: BuildingCompletedEvent,
  catalog: DivineCatalog,
): DivineSuccess {
  const deity = catalog.temples.get(definitionId);
  // The collective temple stands at the settlement. An altar elsewhere is a sanctuary.
  if (!deity || place.kind !== 'settlement') return unchanged(session, state);
  if (state.processed.demolishedBuildingIds.includes(buildingId)) return unchanged(session, state);
  if (state.temple) {
    // An upgrade, or the same event again.
    if (state.temple.buildingId === buildingId && state.temple.deityId === deity.id) {
      return unchanged(session, state);
    }
    throw new RangeError(
      `"${buildingId}" cannot be a temple: "${state.temple.buildingId}" still is the only one`,
    );
  }
  const temple: TempleAllegiance = { buildingId, deityId: deity.id };
  return {
    ...unchanged(session, { ...state, temple }),
    events: [{ type: 'temple-dedicated', ...temple }],
  };
}

function abandonTemple(
  state: DivineState,
  session: GameSession,
  { buildingId }: BuildingDemolishedEvent,
  catalog: DivineCatalog,
): DivineSuccess {
  const { temple, processed } = state;
  // Also when it was demolished before: then it is not the temple any more.
  if (temple?.buildingId !== buildingId) return unchanged(session, state);
  const wrath = startWrath(
    {
      ...state,
      temple: null,
      processed: {
        ...processed,
        demolishedBuildingIds: [...processed.demolishedBuildingIds, buildingId],
      },
    },
    session,
    catalog,
    temple,
  );
  return { ...wrath, events: [{ type: 'temple-abandoned', ...temple }, ...wrath.events] };
}

function reachMilestone(
  state: DivineState,
  session: GameSession,
  { questId, milestoneId, characterIds }: QuestMilestoneEvent,
  catalog: DivineCatalog,
): DivineSuccess {
  const isThis = (other: { readonly questId: string; readonly milestoneId: string }) =>
    other.questId === questId && other.milestoneId === milestoneId;
  const rewards = catalog.rewards.filter(
    ({ trigger }) => trigger.type === 'quest-milestone-reached' && isThis(trigger),
  );
  const appeasements = [...catalog.appeasements.values()].flatMap(({ deity, definition }) =>
    definition.kind === 'milestone' && isThis(definition) ? [{ deity, definition }] : [],
  );
  const { processed } = state;
  if (rewards.length + appeasements.length === 0 || processed.milestones.some(isThis)) {
    return unchanged(session, state);
  }
  let result = giveRewards(
    {
      ...state,
      processed: { ...processed, milestones: [...processed.milestones, { questId, milestoneId }] },
    },
    session,
    rewards,
    characterIds,
    catalog,
  );
  for (const { deity, definition } of appeasements) {
    for (const wrath of activeWraths(result.state, session)) {
      if (wrath.deityId !== deity.id) continue;
      const cause = takeCause(result.state, 'appeasement');
      const ended = endWrathParts(cause.state, session, catalog, wrath, definition.ends, {
        system: 'divine',
        id: cause.id,
      });
      result = {
        ...ended,
        events: [...result.events, ...ended.events],
        requests: [...result.requests, ...ended.requests],
      };
    }
  }
  return result;
}

function endCombat(
  state: DivineState,
  session: GameSession,
  { combatId, cause, outcome, characterIds }: CombatEndedEvent,
  catalog: DivineCatalog,
): DivineSuccess {
  const rewards = catalog.rewards.filter(
    ({ trigger }) =>
      trigger.type === 'combat-ended' &&
      trigger.outcome === outcome &&
      (!trigger.cause || isSameCause(trigger.cause, cause)),
  );
  const { processed } = state;
  if (rewards.length === 0 || processed.combatIds.includes(combatId)) {
    return unchanged(session, state);
  }
  return giveRewards(
    { ...state, processed: { ...processed, combatIds: [...processed.combatIds, combatId] } },
    session,
    rewards,
    characterIds,
    catalog,
  );
}

function giveRewards(
  state: DivineState,
  session: GameSession,
  rewards: readonly DivineReward[],
  characterIds: readonly CharacterId[],
  catalog: DivineCatalog,
): DivineSuccess {
  let next = state;
  const events: DivineEvent[] = [];
  for (const { id, deityId, favor = 0, opportunityIds = [] } of rewards) {
    for (const characterId of characterIds) {
      if (patronOf(next, characterId)?.deityId === deityId) {
        const changed = addFavor(next, catalog, characterId, favor, `reward:${id}`);
        next = changed.state;
        events.push(...changed.events);
      }
      for (const opportunityId of opportunityIds) {
        const unlocked = next.opportunities[characterId] ?? [];
        if (unlocked.includes(opportunityId)) continue;
        next = {
          ...next,
          opportunities: { ...next.opportunities, [characterId]: [...unlocked, opportunityId] },
        };
        events.push({ type: 'divine-opportunity-unlocked', characterId, opportunityId });
      }
    }
  }
  return { ...unchanged(session, next), events };
}
