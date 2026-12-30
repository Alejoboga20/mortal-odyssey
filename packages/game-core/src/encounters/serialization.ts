import { validEntry } from '../inventory/entries.js';
import { restoreRandom } from '../random/index.js';
import { worldClock, type GameSession, type RewardDelivery } from '../session/index.js';
import { startDuration, type RoundDuration } from '../turns/index.js';
import { getEncounterDefinition, getQuestDefinition } from './catalog.js';
import { checkBoard, checkPlacement } from './create.js';
import { drawnEncounterId } from './reactions.js';
import {
  assertDistinct,
  invalid,
  readContentId,
  readCoordinate,
  readId,
  readInteger,
  readList,
  readNullable,
  readOneOf,
  readRecord,
  readText,
} from './reader.js';
import { outcomesOf, outcomesOfChoice } from './structure.js';
import {
  ENCOUNTER_STATUSES,
  QUEST_OBJECTIVE_STATUSES,
  QUEST_STATUSES,
  type EncounterContext,
  type EncounterEnding,
  type EncounterInstance,
  type EncounterParticipation,
  type EncounterState,
  type QuestInstance,
} from './types.js';

export const ENCOUNTER_DATA_VERSION = 1;

/** The JSON-compatible form of the state. */
export interface EncounterStateData extends EncounterState {
  readonly version: typeof ENCOUNTER_DATA_VERSION;
}

export const serializeEncounters = (state: EncounterState): EncounterStateData => ({
  version: ENCOUNTER_DATA_VERSION,
  ...state,
});

/**
 * Restores a state from parsed JSON, which is not trusted. Decides, delivers and publishes nothing:
 * what was completed stays completed, and what was pending is still pending.
 *
 * @param session The session that was saved with it.
 * @throws RangeError or TypeError when the data is not a consistent state of a supported version, or
 * does not fit the content or the session.
 */
export function deserializeEncounters(
  data: unknown,
  session: GameSession,
  context: Pick<EncounterContext, 'catalog' | 'rules'>,
): EncounterState {
  const value = readRecord('state', data);
  if (value.version !== ENCOUNTER_DATA_VERSION) {
    throw new RangeError(`Unsupported encounter data version ${JSON.stringify(value.version)}`);
  }
  const { catalog } = context;
  checkBoard(catalog, session.board);
  const reader = new StateReader(session, context);
  const state: EncounterState = {
    encounters: readList('encounters', value.encounters, reader.encounter),
    quests: readList('quests', value.quests, reader.quest),
    draws: readList('draws', value.draws, (each, what) => {
      const { tableId, count } = readRecord(what, each);
      return { tableId: readContentId(tableId, what), count: readInteger(what, count, 0) };
    }),
    random: restoreRandom(value.random).serialize(),
  };
  assertSame(
    'quests',
    state.quests.map(({ questId }) => questId),
    [...catalog.quests.keys()],
  );
  assertSame(
    'draws',
    state.draws.map(({ tableId }) => tableId),
    [...catalog.tables.keys()],
  );
  const ids = state.encounters.map(({ encounterId }) => encounterId);
  assertDistinct('encounters', [...ids, ...catalog.quests.keys()]);
  // In the order in which they were drawn.
  for (const { tableId, count } of state.draws) {
    assertSame(
      `encounters of table "${tableId}"`,
      ids.filter((id) => id.startsWith(`${tableId}:`)),
      Array.from({ length: count }, (_, index) => drawnEncounterId(tableId, index + 1)),
    );
    if (count > (catalog.tables.get(tableId)?.maximumEncounters ?? 0))
      invalid(`draws of ${tableId}`);
  }
  for (const id of ids.filter((each) => each.includes(':'))) {
    if (!state.draws.some(({ tableId }) => id.startsWith(`${tableId}:`))) invalid(`id "${id}"`);
  }
  return state;
}

/** Arrow functions, so that they can be passed on. */
class StateReader {
  readonly #session: GameSession;
  readonly #context: Pick<EncounterContext, 'catalog' | 'rules'>;

  constructor(session: GameSession, context: Pick<EncounterContext, 'catalog' | 'rules'>) {
    this.#session = session;
    this.#context = context;
  }

  readonly encounter = (data: unknown, at: string): EncounterInstance => {
    const value = readRecord(at, data);
    const encounterId = readId(value.encounterId, at);
    // Drawn ones are compared with their table afterwards.
    if (!encounterId.includes(':')) readContentId(encounterId, at);
    const what = `encounter "${encounterId}"`;
    const definition = getEncounterDefinition(
      this.#context.catalog,
      readContentId(value.definitionId, what),
    );
    const outcomeIds = outcomesOf(definition).map(({ id }) => id);
    const stageIds = definition.stages.map(({ id }) => id);
    const endings = readList(`${what} endings`, value.endings, (each, name): EncounterEnding => {
      const ending = readRecord(name, each);
      const status = readOneOf(name, ending.status, ['resolved', 'failed', 'expired']);
      const outcomeId = readNullable(name, ending.outcomeId, (id) =>
        readOneOf(name, id, outcomeIds),
      );
      if ((status === 'expired') !== (outcomeId === null)) invalid(`${name} outcome`);
      return { status, outcomeId, endedAt: this.#past(ending.endedAt, name) };
    });
    const instance: EncounterInstance = {
      encounterId,
      definitionId: definition.id,
      coordinate: readNullable(what, value.coordinate, readCoordinate),
      status: readOneOf(`${what} status`, value.status, ENCOUNTER_STATUSES),
      stageId: readOneOf(`${what} stage`, value.stageId, stageIds),
      deadline: this.#deadline(value.deadline, what),
      step: readInteger(`${what} step`, value.step, 0),
      endings,
      choices: readList(`${what} choices`, value.choices, (each, name) => {
        const record = readRecord(name, each);
        const choice =
          definition.stages
            .flatMap(({ choices }) => choices)
            .find(({ id }) => id === record.choiceId) ?? invalid(`${name} choice`);
        return {
          ...this.#participation(record, name),
          choiceId: choice.id,
          repetition: readInteger(name, record.repetition, 0, endings.length),
          outcomeId: readOneOf(
            name,
            record.outcomeId,
            outcomesOfChoice(choice).map(({ id }) => id),
          ),
        };
      }),
      combat: readNullable(`${what} combat`, value.combat, (each, name) => {
        const combat = readRecord(name, each);
        return {
          ...this.#participation(combat, name),
          combatId: readId(combat.combatId, name),
          definitionId: readOneOf(
            name,
            combat.definitionId,
            definition.combats.map(({ id }) => id),
          ),
        };
      }),
      deliveries: readList(`${what} deliveries`, value.deliveries, this.#delivery),
    };
    checkPlacement(definition, instance, this.#session.board);
    assertDistinct(
      `${what} deliveries`,
      instance.deliveries.map(({ rewardId }) => rewardId),
    );
    if (instance.deliveries.some(({ rewardId }) => !rewardId.startsWith(`${encounterId}:`))) {
      invalid(`${what} has the reward of another`);
    }

    const { status, step, combat, choices, deadline } = instance;
    const isKnown = status !== 'undiscovered';
    const hasEnded = status === 'resolved' || status === 'failed' || status === 'expired';
    if (hasEnded && endings.at(-1)?.status !== status) invalid(`${what} ending`);
    if (endings.length > definition.repeatability.maximum - (hasEnded ? 0 : 1)) {
      invalid(`${what} repetitions`);
    }
    if (endings.slice(0, hasEnded ? -1 : undefined).some((each) => each.status === 'expired')) {
      invalid(`${what} went on after it expired`);
    }
    if (!isKnown && (step > 0 || choices.length > 0 || endings.length > 0)) {
      invalid(`${what} has a history but was never discovered`);
    }
    if ((deadline !== null) !== (isKnown && definition.deadline !== null)) {
      invalid(`${what} deadline`);
    }
    if (step < choices.length || step < endings.length) invalid(`${what} step`);
    if ((status === 'awaiting-combat') !== (combat !== null)) invalid(`${what} combat`);
    if (combat && combat.combatId !== `${encounterId}:${step}`) invalid(`${what} combat id`);
    return instance;
  };

  readonly quest = (data: unknown, at: string): QuestInstance => {
    const value = readRecord(at, data);
    const definition = getQuestDefinition(this.#context.catalog, readContentId(value.questId, at));
    const { id: questId, milestones, deadlineRounds } = definition;
    const what = `quest "${questId}"`;
    const quest: QuestInstance = {
      questId,
      status: readOneOf(`${what} status`, value.status, QUEST_STATUSES),
      objectives: readList(`${what} objectives`, value.objectives, (each, name) => {
        const { objectiveId, status } = readRecord(name, each);
        return {
          objectiveId: readContentId(objectiveId, name),
          status: readOneOf(name, status, QUEST_OBJECTIVE_STATUSES),
        };
      }),
      deadline: this.#deadline(value.deadline, what),
      characterIds: this.#characters(value.characterIds, what),
      reachedMilestoneIds: readList(`${what} milestones`, value.reachedMilestoneIds, (id, name) =>
        readOneOf(
          name,
          id,
          milestones.map((each) => each.id),
        ),
      ),
      rewards: readList(`${what} rewards`, value.rewards, (each, name) => {
        const { rewardId, delivery } = readRecord(name, each);
        const id = readContentId(rewardId, name);
        const delivered = readNullable(name, delivery, this.#delivery);
        if (delivered && delivered.rewardId !== `${questId}:${id}`) invalid(`${name} delivery`);
        return { rewardId: id, delivery: delivered };
      }),
    };
    assertDistinct(`${what} milestones`, quest.reachedMilestoneIds);
    assertSame(
      `${what} objectives`,
      quest.objectives.map(({ objectiveId }) => objectiveId),
      definition.objectives.map(({ id }) => id),
    );
    assertSame(
      `${what} rewards`,
      quest.rewards.map(({ rewardId }) => rewardId),
      quest.status === 'completed' ? definition.rewards.map(({ id }) => id) : [],
    );
    const { status, deadline } = quest;
    if (status === 'completed') {
      // Otherwise a milestone could be reached again, or never.
      const isMissing = milestones.some(
        ({ id, objectiveId }) => objectiveId === null && !quest.reachedMilestoneIds.includes(id),
      );
      if (isMissing) invalid(`${what} milestones`);
    }
    const hasBegun = status === 'active' || status === 'completed';
    if (hasBegun && (deadline !== null) !== (deadlineRounds !== null)) invalid(`${what} deadline`);
    if (!hasBegun && status !== 'failed' && (deadline || quest.reachedMilestoneIds.length > 0)) {
      invalid(`${what} has not begun`);
    }
    return quest;
  };

  readonly #delivery = (data: unknown, at: string): RewardDelivery => {
    const value = readRecord(at, data);
    const items = (list: unknown) =>
      readList(at, list, (item) => validEntry(item, this.#context.rules.items));
    const remaining = items(value.remaining);
    const cacheId = readNullable(at, value.cacheId, readText);
    if ((cacheId !== null) !== remaining.length > 0) invalid(`${at} cache`);
    return {
      rewardId: readText(value.rewardId, at),
      characterId: this.#character(value.characterId, at),
      accepted: items(value.accepted),
      remaining,
      cacheId,
      drachmas: readInteger(at, value.drachmas, 0),
    };
  };

  #participation(value: Record<string, unknown>, at: string): EncounterParticipation {
    const participantIds = this.#characters(value.participantIds, at);
    const participant = (id: unknown) => readOneOf(at, id, participantIds);
    return {
      characterId: participant(value.characterId),
      performerId: participant(value.performerId),
      recipientId: participant(value.recipientId),
      participantIds,
    };
  }

  #characters(data: unknown, at: string): string[] {
    const ids = readList(at, data, (id, name) => this.#character(id, name));
    assertDistinct(at, ids);
    return ids;
  }

  #character(data: unknown, at: string): string {
    return readOneOf(
      at,
      data,
      this.#session.party.characters.map(({ id }) => id),
    );
  }

  #deadline(data: unknown, of: string): RoundDuration<'world'> | null {
    return readNullable(`${of} deadline`, data, (value, at) => {
      const { clock, startedAt, rounds } = readRecord(at, value);
      readOneOf(at, clock, ['world']);
      const elapsedRounds = this.#past(startedAt, at);
      return startDuration({ kind: 'world', elapsedRounds }, readInteger(at, rounds, 1));
    });
  }

  #past(data: unknown, at: string): number {
    const { elapsedRounds } = worldClock(this.#session);
    return readInteger(at, data, 0, elapsedRounds);
  }
}

function assertSame(what: string, actual: readonly string[], expected: readonly string[]): void {
  if (actual.length !== expected.length || actual.some((id, index) => id !== expected[index])) {
    invalid(`${what} are not those of the content`);
  }
}
