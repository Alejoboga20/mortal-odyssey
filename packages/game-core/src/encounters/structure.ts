import type { EncounterCatalog } from './catalog.js';
import type {
  EncounterChoiceDefinition,
  EncounterCondition,
  EncounterConsequence,
  EncounterDefinition,
  EncounterOutcomeDefinition,
  EncounterRequirement,
  QuestDefinition,
} from './definitions.js';
import { assertDistinct, invalid } from './reader.js';

/**
 * Internal. Checks what single definitions cannot: that they refer to each other correctly, and that
 * every part of them can be reached and comes to an end.
 */
export function checkStructure(catalog: EncounterCatalog): void {
  checkReferences(catalog);
  const reached = reachable(catalog);
  const require = (key: string, message: string) => {
    if (!reached.has(key)) invalid(`${message}: requirements are circular, or nothing leads there`);
  };
  for (const encounter of catalog.encounters.values()) {
    const { id, stages, combats } = encounter;
    require(keys.encounter(id), `encounter "${id}" cannot be discovered`);
    for (const stage of stages) {
      require(keys.stage(id, stage.id), `stage "${stage.id}" of "${id}" cannot be reached`);
      for (const choice of stage.choices) {
        require(keys.choice(id, choice.id), `choice "${choice.id}" of "${id}" cannot be made`);
      }
    }
    for (const combat of combats) {
      require(keys.combat(id, combat.id), `combat "${combat.id}" of "${id}" cannot be reached`);
    }
    checkEndings(encounter);
  }
  for (const { id, objectives } of catalog.quests.values()) {
    require(keys.quest(id, 'active'), `quest "${id}" cannot begin`);
    for (const objective of objectives) {
      require(keys.objective(
        id,
        objective.id,
        'completed',
      ), `objective "${objective.id}" of "${id}" cannot be completed`);
    }
    require(keys.quest(id, 'completed'), `quest "${id}" cannot be completed`);
  }
}

/** Internal. Every outcome of the choices and combats of an encounter. */
export const outcomesOf = ({
  stages,
  combats,
}: Pick<EncounterDefinition, 'stages' | 'combats'>): readonly EncounterOutcomeDefinition[] => [
  ...stages.flatMap(({ choices }) => choices.flatMap(outcomesOfChoice)),
  ...combats.flatMap(({ outcomes }) => Object.values(outcomes)),
];

/** Internal. */
export const outcomesOfChoice = ({
  resolution,
}: EncounterChoiceDefinition): readonly EncounterOutcomeDefinition[] =>
  resolution.kind === 'automatic' ? [resolution.outcome] : Object.values(resolution.outcomes);

/** Internal. Every requirement of the content, for checks of what they refer to. */
export function conditionsOf(catalog: EncounterCatalog): readonly EncounterCondition[] {
  const requirements: EncounterRequirement[] = [];
  for (const { discovery, availability, stages } of catalog.encounters.values()) {
    if ('conditions' in discovery) requirements.push(...discovery.conditions);
    requirements.push(...availability);
    for (const { choices } of stages) {
      for (const choice of choices) requirements.push(...choice.requirements);
    }
  }
  for (const { prerequisites, objectives } of catalog.quests.values()) {
    requirements.push(...prerequisites);
    for (const { goal } of objectives) {
      if (goal.kind === 'requirements') requirements.push(...goal.requirements);
    }
  }
  for (const { entries } of catalog.tables.values()) {
    for (const { conditions } of entries) requirements.push(...conditions);
  }
  return requirements.flatMap((each) => (each.kind === 'any' ? each.of : [each]));
}

/** Internal. */
export const consequencesOf = (encounter: EncounterDefinition): readonly EncounterConsequence[] => [
  ...outcomesOf(encounter).flatMap(({ consequences }) => consequences),
  ...(encounter.deadline?.consequences ?? []),
];

function checkReferences(catalog: EncounterCatalog): void {
  const { encounters, quests, tables } = catalog;
  // Both name the causes of what they ask for.
  assertDistinct('encounters and quests', [...encounters.keys(), ...quests.keys()]);
  const quest = (id: string): QuestDefinition => quests.get(id) ?? invalid(`unknown quest "${id}"`);
  const encounter = (id: string): EncounterDefinition =>
    encounters.get(id) ?? invalid(`unknown encounter "${id}"`);
  const objective = (questId: string, id: string) =>
    quest(questId).objectives.find((each) => each.id === id) ??
    invalid(`quest "${questId}" has no objective "${id}"`);

  for (const condition of conditionsOf(catalog)) {
    if (condition.kind === 'quest') quest(condition.questId);
    if (condition.kind === 'objective') objective(condition.questId, condition.objectiveId);
    if (condition.kind !== 'encounter') continue;
    const outcomes = outcomesOf(encounter(condition.definitionId));
    for (const id of condition.outcomeIds ?? []) {
      const outcome = outcomes.find((each) => each.id === id);
      if (!outcome || !isEnding(outcome)) {
        invalid(`encounter "${condition.definitionId}" cannot end with "${id}"`);
      }
    }
  }

  const consequences = [
    ...[...encounters.values()].flatMap(consequencesOf),
    ...[...quests.values()].flatMap(({ onSuccess, onFailure }) => [...onSuccess, ...onFailure]),
  ];
  for (const consequence of consequences) {
    if (consequence.kind === 'unlock-encounter') encounter(consequence.definitionId);
    if ('questId' in consequence) quest(consequence.questId);
    if (consequence.kind !== 'complete-objective' && consequence.kind !== 'fail-objective') {
      continue;
    }
    const { goal, id } = objective(consequence.questId, consequence.objectiveId);
    if (goal.kind === 'requirements' && goal.keep === 'while-met') {
      invalid(`objective "${id}" follows its requirements, so a consequence cannot decide it`);
    }
  }

  for (const { id, stages, combats } of encounters.values()) {
    for (const { then } of outcomesOf({ stages, combats })) {
      if (then.kind === 'stage' && !stages.some((stage) => stage.id === then.stageId)) {
        invalid(`encounter "${id}" has no stage "${then.stageId}"`);
      }
      if (then.kind === 'combat' && !combats.some((combat) => combat.id === then.combatId)) {
        invalid(`encounter "${id}" has no combat "${then.combatId}"`);
      }
    }
  }
  for (const { id, objectives, routes, milestones } of quests.values()) {
    const named = [
      ...objectives.flatMap(({ after }) => after.map(({ objectiveId }) => objectiveId)),
      ...routes.flat(),
      ...milestones.flatMap(({ objectiveId }) => objectiveId ?? []),
    ];
    for (const objectiveId of named) objective(id, objectiveId);
  }
  assertDistinct(
    'milestones',
    [...quests.values()].flatMap(({ milestones }) => milestones.map(({ id }) => id)),
  );
  for (const { id, entries } of tables.values()) {
    for (const { definitionId } of entries) {
      if (encounter(definitionId).discovery.kind !== 'unlocked') {
        invalid(`table "${id}" needs "${definitionId}" to have the discovery "unlocked"`);
      }
    }
  }
}

const isEnding = ({ then }: EncounterOutcomeDefinition) =>
  then.kind === 'resolved' || then.kind === 'failed';

const keys = {
  encounter: (id: string) => `encounter ${id}`,
  stage: (id: string, stageId: string) => `stage ${id} ${stageId}`,
  choice: (id: string, choiceId: string) => `choice ${id} ${choiceId}`,
  combat: (id: string, combatId: string) => `combat ${id} ${combatId}`,
  resolved: (id: string) => `resolved ${id}`,
  outcome: (id: string, outcomeId: string) => `outcome ${id} ${outcomeId}`,
  quest: (id: string, status: string) => `quest ${id} ${status}`,
  objective: (id: string, objectiveId: string, status: string) =>
    `objective ${id} ${objectiveId} ${status}`,
};

/**
 * Everything that could happen, if dice, combats, items, positions, buildings and facts allow it.
 * Starts with nothing and adds what follows until nothing new does, so whatever waits for itself is
 * never added. It ignores that one thing can rule out another: it is not a proof of solvability.
 */
function reachable({ encounters, quests, tables }: EncounterCatalog): ReadonlySet<string> {
  const reached = new Set<string>();

  const isMet = (condition: EncounterCondition): boolean => {
    switch (condition.kind) {
      case 'encounter': {
        const { definitionId, outcomeIds } = condition;
        if (outcomeIds === null) return reached.has(keys.resolved(definitionId));
        return outcomeIds.some((id) => reached.has(keys.outcome(definitionId, id)));
      }
      case 'quest':
        return reached.has(keys.quest(condition.questId, condition.status));
      case 'objective':
        return reached.has(
          keys.objective(condition.questId, condition.objectiveId, condition.status),
        );
      default:
        return true;
    }
  };
  const areMet = (requirements: readonly EncounterRequirement[]) =>
    requirements.every((each) => (each.kind === 'any' ? each.of.some(isMet) : isMet(each)));

  const follow = (consequences: readonly EncounterConsequence[]) => {
    for (const each of consequences) {
      if (each.kind === 'unlock-encounter') reached.add(keys.encounter(each.definitionId));
      if (each.kind === 'activate-quest') reached.add(keys.quest(each.questId, 'active'));
      if (each.kind === 'fail-quest') reached.add(keys.quest(each.questId, 'failed'));
      if (each.kind === 'complete-objective' || each.kind === 'fail-objective') {
        const status = each.kind === 'complete-objective' ? 'completed' : 'failed';
        reached.add(keys.objective(each.questId, each.objectiveId, status));
      }
    }
  };

  const visitEncounter = (encounter: EncounterDefinition) => {
    const { id, discovery, availability, stages, combats, deadline } = encounter;
    const isFound =
      discovery.kind === 'world-event' ||
      ('conditions' in discovery && areMet(discovery.conditions));
    if (isFound) reached.add(keys.encounter(id));
    if (!reached.has(keys.encounter(id))) return;
    follow(deadline?.consequences ?? []);
    if (!areMet(availability)) return;
    const visit = ({ id: outcomeId, consequences, then }: EncounterOutcomeDefinition) => {
      reached.add(keys.outcome(id, outcomeId));
      follow(consequences);
      if (then.kind === 'resolved') reached.add(keys.resolved(id));
      if (then.kind === 'stage') reached.add(keys.stage(id, then.stageId));
      if (then.kind === 'combat') reached.add(keys.combat(id, then.combatId));
    };
    for (const [index, stage] of stages.entries()) {
      if (index === 0) reached.add(keys.stage(id, stage.id));
      if (!reached.has(keys.stage(id, stage.id))) continue;
      for (const choice of stage.choices) {
        if (!areMet(choice.requirements)) continue;
        reached.add(keys.choice(id, choice.id));
        outcomesOfChoice(choice).forEach(visit);
      }
    }
    for (const combat of combats) {
      if (reached.has(keys.combat(id, combat.id))) Object.values(combat.outcomes).forEach(visit);
    }
  };

  const visitQuest = (quest: QuestDefinition) => {
    const { id, activation, prerequisites, objectives, routes, deadlineRounds } = quest;
    if (activation !== 'consequence' && areMet(prerequisites)) {
      reached.add(keys.quest(id, 'active'));
    }
    if (reached.has(keys.quest(id, 'active'))) {
      const has = (objectiveId: string, status: string) =>
        reached.has(keys.objective(id, objectiveId, status));
      for (const { id: objectiveId, after, goal } of objectives) {
        const isOpen = after.every((each) => has(each.objectiveId, each.status));
        if (isOpen && goal.kind === 'requirements' && areMet(goal.requirements)) {
          reached.add(keys.objective(id, objectiveId, 'completed'));
        }
      }
      if (routes.some((route) => route.every((objectiveId) => has(objectiveId, 'completed')))) {
        reached.add(keys.quest(id, 'completed'));
      }
      const canFail = routes.every((route) =>
        route.some((objectiveId) => has(objectiveId, 'failed')),
      );
      if (deadlineRounds !== null || canFail) reached.add(keys.quest(id, 'failed'));
    }
    if (reached.has(keys.quest(id, 'completed'))) follow(quest.onSuccess);
    if (reached.has(keys.quest(id, 'failed'))) follow(quest.onFailure);
  };

  let before = -1;
  while (before !== reached.size) {
    before = reached.size;
    for (const { entries } of tables.values()) {
      for (const { definitionId, conditions } of entries) {
        if (areMet(conditions)) reached.add(keys.encounter(definitionId));
      }
    }
    for (const encounter of encounters.values()) visitEncounter(encounter);
    for (const quest of quests.values()) visitQuest(quest);
  }
  return reached;
}

/** From every stage and combat there is a way to an ending. */
function checkEndings({ id, stages, combats }: EncounterDefinition): void {
  const places = [
    ...stages.map((stage) => ({
      name: `stage ${stage.id}`,
      outcomes: stage.choices.flatMap(outcomesOfChoice),
    })),
    ...combats.map((combat) => ({
      name: `combat ${combat.id}`,
      outcomes: Object.values(combat.outcomes),
    })),
  ];
  const ending = new Set<string>();
  const leadsToEnd = (outcome: EncounterOutcomeDefinition): boolean => {
    const { then } = outcome;
    if (then.kind === 'stage') return ending.has(`stage ${then.stageId}`);
    if (then.kind === 'combat') return ending.has(`combat ${then.combatId}`);
    return true;
  };
  let before = -1;
  while (before !== ending.size) {
    before = ending.size;
    for (const { name, outcomes } of places) if (outcomes.some(leadsToEnd)) ending.add(name);
  }
  const endless = places.find(({ name }) => !ending.has(name));
  if (endless) invalid(`${endless.name} of encounter "${id}" never comes to an end`);
}
