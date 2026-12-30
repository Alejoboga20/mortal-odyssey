import { addHexes, explorationStatus, hexDistance, type HexCoordinate } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import type { Cause, EffectSubject, IntegrationRequest } from '../integration/index.js';
import {
  deliverReward,
  revealTiles,
  worldClock,
  type GameSession,
  type RewardDelivery,
  type SessionSuccess,
  type SessionTransition,
} from '../session/index.js';
import { remainingRounds, startDuration, type RoundDuration } from '../turns/index.js';
import { getEncounterDefinition, getQuestDefinition } from './catalog.js';
import type {
  EncounterArea,
  EncounterConsequence,
  EncounterOutcomeDefinition,
  EncounterRewardDefinition,
  EncounterTarget,
} from './definitions.js';
import { payAvailable, payCost, toItemEntries } from './payments.js';
import { invalid } from './reader.js';
import { areRequirementsMet } from './requirements.js';
import type {
  EncounterContext,
  EncounterEnding,
  EncounterInstance,
  EncounterParticipation,
  EncounterState,
  EncounterSystemEvent,
  EncounterTransition,
  QuestInstance,
  QuestObjectiveStatus,
} from './types.js';

export type EncounterSuccess = Extract<EncounterTransition, { readonly ok: true }>;

/** Internal. How encounters and quests name themselves in requests. */
export const encounterCause = (id: string): Cause => ({ system: 'encounters', id });

/** Internal. */
export const isOver = (deadline: RoundDuration<'world'> | null, session: GameSession): boolean =>
  deadline !== null && remainingRounds(deadline, worldClock(session)) === 0;

export const isOpen = ({ status }: EncounterInstance): boolean =>
  status === 'available' || status === 'in-progress';

/** Who made something happen, and what its requests are called. */
interface Source {
  readonly causeId: string;
  /** Unique for each time that consequences follow. */
  readonly requestPrefix: string;
  readonly coordinate: HexCoordinate | null;
  readonly encounterId: string | null;
  readonly participation: EncounterParticipation | null;
}

/**
 * Internal. Carries out one command or reaction. It changes only itself: the states it holds are
 * immutable, and whoever created it returns `result()` or forgets it. Everything that can be refused
 * was checked before.
 */
export class EncounterProgress {
  readonly #context: EncounterContext;
  #session: GameSession;
  #state: EncounterState;
  readonly #events: EncounterSystemEvent[] = [];
  readonly #requests: IntegrationRequest[] = [];
  /** Whoever gets the credit for objectives that are completed now. */
  #contributorIds: readonly CharacterId[] = [];
  #hasChanged = false;

  constructor(state: EncounterState, session: GameSession, context: EncounterContext) {
    this.#state = state;
    this.#session = session;
    this.#context = context;
  }

  result(): EncounterSuccess {
    return {
      ok: true,
      session: this.#session,
      state: this.#state,
      events: this.#events,
      requests: this.#requests,
    };
  }

  /** Keeps the result of a step of the session. */
  keep({ session, events }: SessionSuccess): void {
    this.#session = session;
    this.#events.push(...events);
  }

  record(event: EncounterSystemEvent): void {
    this.#events.push(event);
  }

  encounter(encounterId: string): EncounterInstance {
    return (
      this.#state.encounters.find((each) => each.encounterId === encounterId) ??
      invalid(`unknown encounter "${encounterId}"`)
    );
  }

  changeEncounter(encounterId: string, change: Partial<EncounterInstance>): void {
    this.#hasChanged = true;
    this.#state = {
      ...this.#state,
      encounters: this.#state.encounters.map((each) =>
        each.encounterId === encounterId ? { ...each, ...change } : each,
      ),
    };
  }

  discover(encounterId: string, type: 'encounter-discovered' | 'encounter-reopened'): void {
    const { definitionId } = this.encounter(encounterId);
    const { deadline } = getEncounterDefinition(this.#context.catalog, definitionId);
    this.changeEncounter(encounterId, {
      status: 'available',
      deadline: deadline && startDuration(worldClock(this.#session), deadline.rounds),
    });
    this.record({ type, encounterId, definitionId });
  }

  /** Applies an outcome: of a choice, or of the combat that was pending. */
  settle(
    encounterId: string,
    outcome: EncounterOutcomeDefinition,
    { characterId, performerId, recipientId, participantIds }: EncounterParticipation,
  ): void {
    const participation = { characterId, performerId, recipientId, participantIds };
    const { definitionId, coordinate, step: before } = this.encounter(encounterId);
    const step = before + 1;
    const { id: outcomeId, narrative, consequences, then } = outcome;
    this.#contributorIds = participantIds;
    this.changeEncounter(encounterId, { step, combat: null, status: 'in-progress' });
    this.record({ type: 'encounter-outcome', encounterId, definitionId, outcomeId, narrative });
    this.#follow(consequences, {
      causeId: encounterId,
      requestPrefix: `${encounterId}:${step}`,
      coordinate,
      encounterId,
      participation,
    });
    switch (then.kind) {
      case 'resolved':
      case 'failed':
        this.#end(encounterId, then.kind, outcomeId);
        return;
      case 'stage':
        this.changeEncounter(encounterId, { stageId: then.stageId });
        return;
      case 'combat':
        this.#startCombat(encounterId, then.combatId, participation);
    }
  }

  activateQuest(questId: string, characterIds: readonly CharacterId[]): void {
    const { deadlineRounds } = getQuestDefinition(this.#context.catalog, questId);
    this.#changeQuest(questId, {
      status: 'active',
      characterIds: union(this.#quest(questId).characterIds, characterIds),
      deadline:
        deadlineRounds === null ? null : startDuration(worldClock(this.#session), deadlineRounds),
    });
    this.record({ type: 'quest-activated', questId });
  }

  /** The caller has checked that it is due. */
  deliverQuestReward(questId: string, rewardId: string, characterId: CharacterId): void {
    const { rewards } = getQuestDefinition(this.#context.catalog, questId);
    const reward = rewards.find(({ id }) => id === rewardId) ?? invalid(`reward "${rewardId}"`);
    const delivery = this.#deliver(`${questId}:${rewardId}`, characterId, reward);
    this.#changeQuest(questId, {
      rewards: this.#quest(questId).rewards.map((each) =>
        each.rewardId === rewardId ? { rewardId, delivery } : each,
      ),
    });
  }

  /**
   * Whatever follows from the current states: deadlines, repetitions, discoveries and quests, until
   * nothing else does. This ends, because statuses only go forward: objectives that can open again
   * depend on nothing that changes here, and a repetition needs time.
   */
  run(): void {
    do {
      this.#hasChanged = false;
      for (const { encounterId } of this.#state.encounters) this.#updateEncounter(encounterId);
      for (const { questId } of this.#state.quests) this.#updateQuest(questId);
    } while (this.#hasChanged);
  }

  #updateEncounter(encounterId: string): void {
    const instance = this.encounter(encounterId);
    const { definitionId, status, coordinate, endings, deadline } = instance;
    const definition = getEncounterDefinition(this.#context.catalog, definitionId);

    if (status === 'undiscovered') {
      if (this.#isFound(instance)) this.discover(encounterId, 'encounter-discovered');
      return;
    }
    // A combat that has begun is fought out, even if the time runs out meanwhile.
    if (isOpen(instance) && isOver(deadline, this.#session)) {
      const step = instance.step + 1;
      this.changeEncounter(encounterId, { step });
      this.#end(encounterId, 'expired', null);
      this.#follow(definition.deadline?.consequences ?? [], {
        causeId: encounterId,
        requestPrefix: `${encounterId}:${step}`,
        coordinate,
        encounterId,
        participation: null,
      });
      return;
    }
    const last = endings.at(-1);
    const { maximum, afterRounds } = definition.repeatability;
    if ((status !== 'resolved' && status !== 'failed') || !last || endings.length >= maximum) {
      return;
    }
    if (worldClock(this.#session).elapsedRounds - last.endedAt >= afterRounds) {
      this.changeEncounter(encounterId, { stageId: definition.stages[0]?.id ?? invalid('stage') });
      this.discover(encounterId, 'encounter-reopened');
    }
  }

  #isFound({ definitionId, coordinate }: EncounterInstance): boolean {
    const { discovery } = getEncounterDefinition(this.#context.catalog, definitionId);
    if (discovery.kind === 'unlocked' || discovery.kind === 'world-event') return false;
    const { exploration, positions } = this.#session;
    if (discovery.kind === 'tile') {
      const status = coordinate ? explorationStatus(exploration, coordinate) : 'unknown';
      if (status === 'unknown' || (discovery.status === 'visible' && status !== 'visible')) {
        return false;
      }
    }
    if (discovery.kind === 'presence') {
      const isNear = (position: HexCoordinate) =>
        coordinate !== null && hexDistance(position, coordinate) <= discovery.radius;
      if (!Object.values(positions).some(isNear)) return false;
    }
    return areRequirementsMet(discovery.conditions, this.#subject());
  }

  #updateQuest(questId: string): void {
    const definition = getQuestDefinition(this.#context.catalog, questId);
    const { activation, prerequisites, routes, milestones } = definition;
    const { status, deadline } = this.#quest(questId);

    if (status === 'unavailable') {
      if (activation === 'consequence') return;
      if (!areRequirementsMet(prerequisites, this.#subject())) return;
      if (activation === 'automatic') {
        this.activateQuest(questId, []);
      } else {
        this.#changeQuest(questId, { status: 'available' });
        this.record({ type: 'quest-available', questId });
      }
      return;
    }
    if (status !== 'active') return;
    // Before the objectives, so that nothing is completed after the time.
    if (isOver(deadline, this.#session)) {
      this.#failQuest(questId, 'deadline');
      return;
    }

    for (const { id, after, goal } of definition.objectives) {
      const current = this.#objectiveStatus(questId, id);
      const areBeforeDone = after.every(
        (each) => this.#objectiveStatus(questId, each.objectiveId) === each.status,
      );
      if (current === 'locked' && areBeforeDone) this.#changeObjective(questId, id, 'active');
      if (goal.kind !== 'requirements') continue;
      const isMet = areRequirementsMet(goal.requirements, this.#subject());
      const now = this.#objectiveStatus(questId, id);
      if (now === 'active' && isMet) this.#changeObjective(questId, id, 'completed');
      if (now === 'completed' && !isMet && goal.keep === 'while-met') {
        this.#changeObjective(questId, id, 'active');
      }
    }
    for (const { id, objectiveId } of milestones) {
      if (objectiveId && this.#objectiveStatus(questId, objectiveId) === 'completed') {
        this.#reachMilestone(questId, id);
      }
    }

    const has = (wanted: QuestObjectiveStatus) => (objectiveId: string) =>
      this.#objectiveStatus(questId, objectiveId) === wanted;
    if (routes.some((route) => route.every(has('completed')))) this.#completeQuest(questId);
    else if (routes.every((route) => route.some(has('failed')))) {
      this.#failQuest(questId, 'no-route-left');
    }
  }

  #completeQuest(questId: string): void {
    const { milestones, rewards, onSuccess } = getQuestDefinition(this.#context.catalog, questId);
    this.#changeQuest(questId, {
      status: 'completed',
      rewards: rewards.map(({ id }) => ({ rewardId: id, delivery: null })),
    });
    this.record({ type: 'quest-completed', questId });
    for (const { id, objectiveId } of milestones) {
      if (objectiveId === null) this.#reachMilestone(questId, id);
    }
    for (const { id } of rewards) this.record({ type: 'quest-reward-due', questId, rewardId: id });
    this.#follow(onSuccess, ofQuest(questId));
  }

  #failQuest(questId: string, reason: 'deadline' | 'consequence' | 'no-route-left'): void {
    this.#changeQuest(questId, { status: 'failed' });
    this.record({ type: 'quest-failed', questId, reason });
    const { onFailure } = getQuestDefinition(this.#context.catalog, questId);
    this.#follow(onFailure, ofQuest(questId));
  }

  /** Once: what was reached is remembered, also when its objective opens again. */
  #reachMilestone(questId: string, milestoneId: string): void {
    const { reachedMilestoneIds, characterIds } = this.#quest(questId);
    if (reachedMilestoneIds.includes(milestoneId)) return;
    this.#changeQuest(questId, { reachedMilestoneIds: [...reachedMilestoneIds, milestoneId] });
    const { line } = getQuestDefinition(this.#context.catalog, questId);
    this.record({
      type: 'quest-milestone-reached',
      questId,
      milestoneId,
      line,
      // The main story is everyone's. Without anybody in particular, so is a side quest.
      characterIds: line === 'main' || characterIds.length === 0 ? this.#partyIds() : characterIds,
    });
  }

  #follow(consequences: readonly EncounterConsequence[], source: Source): void {
    const cause = encounterCause(source.causeId);
    let requests = 0;
    const nextId = () => `${source.requestPrefix}:${++requests}`;
    for (const consequence of consequences) {
      switch (consequence.kind) {
        case 'reveal-tiles':
          this.keep(revealTiles(this.#session, tilesOf(consequence.area, source)));
          break;
        case 'unlock-encounter':
          for (const { encounterId, definitionId, status } of this.#state.encounters) {
            if (definitionId === consequence.definitionId && status === 'undiscovered') {
              this.discover(encounterId, 'encounter-discovered');
            }
          }
          break;
        case 'activate-quest': {
          const { status } = this.#quest(consequence.questId);
          if (status === 'unavailable' || status === 'available') {
            this.activateQuest(consequence.questId, source.participation?.participantIds ?? []);
          }
          break;
        }
        case 'fail-quest': {
          const { status } = this.#quest(consequence.questId);
          if (status !== 'completed' && status !== 'failed') {
            this.#failQuest(consequence.questId, 'consequence');
          }
          break;
        }
        case 'complete-objective':
        case 'fail-objective': {
          const { questId, objectiveId } = consequence;
          const { status } = this.#quest(questId);
          const objective = this.#objectiveStatus(questId, objectiveId);
          const isDecided = objective === 'completed' || objective === 'failed';
          if (status !== 'completed' && status !== 'failed' && !isDecided) {
            const result = consequence.kind === 'complete-objective' ? 'completed' : 'failed';
            this.#changeObjective(questId, objectiveId, result);
          }
          break;
        }
        case 'apply-effect':
          for (const subject of this.#subjects(consequence.to, source)) {
            const { definitionId, duration } = consequence;
            const effectId = nextId();
            const request = { type: 'apply-effect', effectId, definitionId } as const;
            this.#requests.push({ ...request, subject, cause, duration });
          }
          break;
        case 'remove-effect':
          for (const subject of this.#subjects(consequence.to, source)) {
            const { definitionId } = consequence;
            const select = { by: 'definition', definitionId, subject } as const;
            this.#requests.push({ type: 'remove-effects', select, cause });
          }
          break;
        case 'remove-own-effects':
          this.#requests.push({ type: 'remove-effects', select: { by: 'cause', cause }, cause });
          break;
        case 'change-health':
          for (const subject of this.#subjects(consequence.to, source)) {
            const { amount } = consequence;
            this.#requests.push({ type: 'change-health', subject, amount, cause });
          }
          break;
        case 'change-traversal':
          this.#requests.push({
            type: 'change-traversal',
            changeId: nextId(),
            cause,
            coordinates: tilesOf(consequence.area, source),
            effect: consequence.effect,
            rounds: consequence.rounds,
          });
          break;
        case 'end-own-traversal-changes':
          this.#requests.push({ type: 'end-traversal-changes', cause });
          break;
        case 'reward':
          this.#reward(consequence.reward, source);
          break;
        case 'pay': {
          const { characterId } = participationOf(source);
          const pay = consequence.policy === 'required' ? payCost : payAvailable;
          this.keep(certain(pay(this.#session, characterId, consequence.cost)));
        }
      }
    }
  }

  /** Once per repetition, however often the outcome happens. */
  #reward(reward: EncounterRewardDefinition, source: Source): void {
    const { recipientId, participantIds } = participationOf(source);
    const encounterId = source.encounterId ?? invalid('a reward without an encounter');
    const base = `${encounterId}:${this.encounter(encounterId).endings.length}:${reward.id}`;
    const isForAll = reward.recipient === 'each-participant';
    for (const characterId of isForAll ? participantIds : [recipientId]) {
      const rewardId = isForAll ? `${base}:${characterId}` : base;
      const { deliveries } = this.encounter(encounterId);
      if (deliveries.some((delivery) => delivery.rewardId === rewardId)) continue;
      const delivery = this.#deliver(rewardId, characterId, reward);
      this.changeEncounter(encounterId, { deliveries: [...deliveries, delivery] });
    }
  }

  #deliver(
    rewardId: string,
    characterId: CharacterId,
    { items, drachmas }: Pick<EncounterRewardDefinition, 'items' | 'drachmas'>,
  ): RewardDelivery {
    const { rules } = this.#context;
    const entries = toItemEntries(rewardId, items, rules.items);
    const reward = { rewardId, characterId, items: entries, drachmas };
    const delivered = deliverReward(this.#session, reward, rules);
    this.keep(delivered);
    for (const event of delivered.events) {
      if (event.type !== 'reward-delivered') continue;
      const { accepted, remaining, cacheId } = event;
      return { rewardId, characterId, accepted, remaining, cacheId, drachmas };
    }
    throw new Error(`The session did not report the reward "${rewardId}"`);
  }

  #startCombat(encounterId: string, id: string, participation: EncounterParticipation): void {
    const { definitionId, step } = this.encounter(encounterId);
    const { combats } = getEncounterDefinition(this.#context.catalog, definitionId);
    const combat = combats.find((each) => each.id === id) ?? invalid(`combat "${id}"`);
    const combatId = `${encounterId}:${step}`;
    this.changeEncounter(encounterId, {
      status: 'awaiting-combat',
      combat: { ...participation, combatId, definitionId: id },
    });
    this.record({ type: 'encounter-combat-requested', encounterId, definitionId, combatId });
    this.#requests.push({
      type: 'start-combat',
      combatId,
      cause: encounterCause(encounterId),
      characterIds: participation.participantIds,
      enemies: combat.enemyDefinitionIds.map((enemy, index) => ({
        participantId: `${combatId}:enemy-${index + 1}`,
        definitionId: enemy,
      })),
      arenaId: combat.arenaId,
    });
  }

  #end(encounterId: string, status: EncounterEnding['status'], outcomeId: string | null): void {
    const { definitionId, endings } = this.encounter(encounterId);
    const endedAt = worldClock(this.#session).elapsedRounds;
    this.changeEncounter(encounterId, {
      status,
      endings: [...endings, { status, outcomeId, endedAt }],
    });
    this.record({ type: 'encounter-ended', encounterId, definitionId, status, outcomeId });
  }

  #quest(questId: string): QuestInstance {
    return (
      this.#state.quests.find((each) => each.questId === questId) ??
      invalid(`unknown quest "${questId}"`)
    );
  }

  #changeQuest(questId: string, change: Partial<QuestInstance>): void {
    this.#hasChanged = true;
    this.#state = {
      ...this.#state,
      quests: this.#state.quests.map((each) =>
        each.questId === questId ? { ...each, ...change } : each,
      ),
    };
  }

  #objectiveStatus(questId: string, objectiveId: string): QuestObjectiveStatus {
    const { objectives } = this.#quest(questId);
    const objective = objectives.find((each) => each.objectiveId === objectiveId);
    return objective?.status ?? invalid(`unknown objective "${objectiveId}"`);
  }

  #changeObjective(questId: string, objectiveId: string, status: QuestObjectiveStatus): void {
    const { objectives, characterIds } = this.#quest(questId);
    this.#changeQuest(questId, {
      objectives: objectives.map((each) =>
        each.objectiveId === objectiveId ? { objectiveId, status } : each,
      ),
      ...(status === 'completed' && { characterIds: union(characterIds, this.#contributorIds) }),
    });
    this.record({ type: 'quest-objective-changed', questId, objectiveId, status });
  }

  #subject() {
    return { state: this.#state, session: this.#session, context: this.#context };
  }

  #partyIds(): readonly CharacterId[] {
    return this.#session.party.characters.map(({ id }) => id);
  }

  #subjects(to: EncounterTarget, source: Source): readonly EffectSubject[] {
    const idsOf = (): readonly CharacterId[] => {
      if (to === 'party') return this.#partyIds();
      const { characterId, performerId, participantIds } = participationOf(source);
      if (to === 'participants') return participantIds;
      return [to === 'actor' ? characterId : performerId];
    };
    return idsOf().map((characterId) => ({ kind: 'character', characterId }));
  }
}

const ofQuest = (questId: string): Source => ({
  causeId: questId,
  // A quest is completed or fails once.
  requestPrefix: questId,
  coordinate: null,
  encounterId: null,
  participation: null,
});

const participationOf = ({ participation, causeId }: Source): EncounterParticipation =>
  participation ?? invalid(`nobody takes part in "${causeId}"`);

function tilesOf({ origin, coordinates }: EncounterArea, { coordinate, causeId }: Source) {
  if (origin === 'board') return coordinates;
  const own = coordinate ?? invalid(`"${causeId}" has no tile`);
  return coordinates.map((each) => addHexes(own, each));
}

/** For steps that were tried before anything was rolled. */
function certain(transition: SessionTransition): SessionSuccess {
  if (transition.ok) return transition;
  throw new Error(`A checked consequence was refused: ${transition.reason}`);
}

const union = (a: readonly string[], b: readonly string[]): readonly string[] => [
  ...new Set([...a, ...b]),
];
