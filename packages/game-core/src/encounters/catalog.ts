import { ATTRIBUTE_IDS, PARTY_SIZE, type CharacterCatalog } from '../characters/index.js';
import { parseTraversalEffect } from '../integration/parse.js';
import { getItemDefinition, type ItemCatalog } from '../inventory/index.js';
import {
  CHECK_OUTCOMES,
  parseSkillCheckSpecification,
  supportedOutcomes,
  type CheckOutcome,
} from '../skill-checks/index.js';
import type {
  EncounterChoiceDefinition,
  EncounterCombatDefinition,
  EncounterCondition,
  EncounterConsequence,
  EncounterContent,
  EncounterCost,
  EncounterDefinition,
  EncounterDiscovery,
  EncounterItemAmount,
  EncounterOutcomeDefinition,
  EncounterRequirement,
  EncounterStageDefinition,
  EncounterTableDefinition,
  EncounterTarget,
  QuestDefinition,
  QuestObjectiveDefinition,
} from './definitions.js';
import {
  assertDistinct,
  invalid,
  readChange,
  readContentId,
  readCoordinate,
  readCoordinates,
  readId,
  readInteger,
  readList,
  readNullable,
  readOneOf,
  readRecord,
  readText,
} from './reader.js';
import { checkStructure, outcomesOf } from './structure.js';

/** Checked content. Holds Maps and is never saved: save the version of the content instead. */
export interface EncounterCatalog {
  readonly encounters: ReadonlyMap<string, EncounterDefinition>;
  readonly quests: ReadonlyMap<string, QuestDefinition>;
  readonly tables: ReadonlyMap<string, EncounterTableDefinition>;
}

/** The content that encounters refer to. Effects, enemies, arenas and buildings are not checked. */
export interface EncounterReferences {
  readonly items: ItemCatalog;
  readonly characters: CharacterCatalog;
}

/**
 * Checks content, which may be parsed JSON, and returns a copy without unknown fields.
 *
 * Also refuses stories that cannot work by their structure: a quest, stage or objective that nothing
 * leads to, circular prerequisites, and encounters without an end. It does not prove that players can
 * win: resources, positions, dice and buildings are assumed to be possible.
 *
 * @throws RangeError or TypeError when a definition is invalid.
 */
export function createEncounterCatalog(
  data: EncounterContent,
  references: EncounterReferences,
): EncounterCatalog {
  const content = readRecord('content', data);
  const read = new DefinitionReader(references);
  const catalog: EncounterCatalog = {
    encounters: byId('encounter', readList('encounters', content.encounters, read.encounter)),
    quests: byId('quest', readList('quests', content.quests, read.quest)),
    tables: byId('table', readList('tables', content.tables, read.table)),
  };
  checkStructure(catalog);
  return catalog;
}

/** Internal. */
export function getEncounterDefinition(catalog: EncounterCatalog, id: string): EncounterDefinition {
  return catalog.encounters.get(id) ?? invalid(`unknown encounter "${id}"`);
}

/** Internal. */
export function getQuestDefinition(catalog: EncounterCatalog, id: string): QuestDefinition {
  return catalog.quests.get(id) ?? invalid(`unknown quest "${id}"`);
}

/** Where a consequence is written. It decides who can be meant, and whether it can be refused. */
type Place = 'choice' | 'combat' | 'world';

/** Arrow functions, so that they can be passed on. */
class DefinitionReader {
  readonly #references: EncounterReferences;

  constructor(references: EncounterReferences) {
    this.#references = references;
  }

  readonly encounter = (data: unknown, at: string): EncounterDefinition => {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const what = `encounter "${id}"`;
    const location = readRecord(`${what} location`, value.location);
    const participants = readRecord(`${what} participants`, value.participants);
    const minimum = readInteger(`${what} minimum`, participants.minimum, 1, PARTY_SIZE);
    const repeatability = readRecord(`${what} repeatability`, value.repeatability);
    const maximum = readInteger(`${what} repetitions`, repeatability.maximum, 1);
    const definition: EncounterDefinition = {
      id,
      ...texts(value, what),
      location:
        readOneOf(`${what} location`, location.kind, ['tile', 'anywhere']) === 'anywhere'
          ? { kind: 'anywhere' }
          : {
              kind: 'tile',
              radius: readInteger(`${what} radius`, location.radius, 0),
              terrainIds: readNullable(`${what} terrain`, location.terrainIds, (terrain, name) =>
                readList(name, terrain, readText, 1),
              ),
            },
      discovery: this.#discovery(value.discovery, what),
      availability: this.#requirements(value.availability, `${what} availability`, 'choice'),
      participants: {
        minimum,
        maximum: readInteger(`${what} maximum`, participants.maximum, minimum, PARTY_SIZE),
        maximumDistance: readNullable(
          `${what} distance`,
          participants.maximumDistance,
          (distance, name) => readInteger(name, distance, 0),
        ),
      },
      stages: readList(
        `${what} stages`,
        value.stages,
        (stage, name) => this.#stage(stage, name),
        1,
      ),
      combats: readList(`${what} combats`, value.combats, (combat, name) =>
        this.#combat(combat, name),
      ),
      repeatability: {
        maximum,
        afterRounds: readInteger(
          `${what} rounds until it repeats`,
          repeatability.afterRounds,
          maximum === 1 ? 0 : 1,
        ),
      },
      deadline: readNullable(`${what} deadline`, value.deadline, (deadline, name) => {
        const { rounds, consequences } = readRecord(name, deadline);
        return {
          rounds: readInteger(name, rounds, 1),
          consequences: this.#consequences(consequences, name, 'world'),
        };
      }),
    };

    const { stages, combats } = definition;
    const choices = stages.flatMap((stage) => stage.choices);
    const outcomes = outcomesOf(definition);
    for (const [name, list] of Object.entries({ stages, combats, choices, outcomes })) {
      assertDistinct(`${what} ${name}`, idsOf(list));
    }
    const consequences = [
      ...outcomes.flatMap((outcome) => outcome.consequences),
      ...(definition.deadline?.consequences ?? []),
    ];
    assertDistinct(
      `${what} rewards`,
      consequences.flatMap((each) => (each.kind === 'reward' ? [each.reward.id] : [])),
    );
    if (definition.location.kind === 'anywhere') {
      const { kind } = definition.discovery;
      if (kind === 'tile' || kind === 'presence') invalid(`${what} has no tile to be found on`);
      assertNoOwnTiles(consequences, what);
    }
    return definition;
  };

  readonly quest = (data: unknown, at: string): QuestDefinition => {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const what = `quest "${id}"`;
    const definition: QuestDefinition = {
      id,
      line: readOneOf(`${what} line`, value.line, ['main', 'side']),
      ...texts(value, what),
      prerequisites: this.#requirements(value.prerequisites, `${what} prerequisites`, 'world'),
      activation: readOneOf(`${what} activation`, value.activation, [
        'automatic',
        'accept',
        'consequence',
      ]),
      objectives: readList(
        `${what} objectives`,
        value.objectives,
        (objective, name) => this.#objective(objective, name),
        1,
      ),
      routes: readList(
        `${what} routes`,
        value.routes,
        (route, name) => readList(name, route, readContentId, 1),
        1,
      ),
      deadlineRounds: readNullable(`${what} deadline`, value.deadlineRounds, (rounds, name) =>
        readInteger(name, rounds, 1),
      ),
      milestones: readList(`${what} milestones`, value.milestones, (milestone, name) => {
        const { id: milestoneId, objectiveId } = readRecord(name, milestone);
        return {
          id: readContentId(milestoneId, name),
          objectiveId: readNullable(name, objectiveId, readContentId),
        };
      }),
      rewards: readList(`${what} rewards`, value.rewards, (reward, name) =>
        this.#reward(reward, name),
      ),
      onSuccess: this.#consequences(value.onSuccess, `${what} success`, 'world'),
      onFailure: this.#consequences(value.onFailure, `${what} failure`, 'world'),
    };
    const { objectives, routes, rewards, prerequisites } = definition;
    assertDistinct(`${what} objectives`, idsOf(objectives));
    assertDistinct(`${what} rewards`, idsOf(rewards));
    for (const route of routes) assertDistinct(`${what} route`, route);
    if (definition.activation === 'consequence' && prerequisites.length > 0) {
      invalid(`${what} is activated by a consequence, which ignores its prerequisites`);
    }
    assertNoOwnTiles([...definition.onSuccess, ...definition.onFailure], what);
    return definition;
  };

  readonly table = (data: unknown, at: string): EncounterTableDefinition => {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const what = `table "${id}"`;
    const entries = readList(
      `${what} entries`,
      value.entries,
      (entry, name) => {
        const each = readRecord(name, entry);
        return {
          definitionId: readContentId(each.definitionId, name),
          weight: readInteger(`${name} weight`, each.weight, 1),
          maximum: readInteger(`${name} maximum`, each.maximum, 1),
          conditions: this.#requirements(each.conditions, name, 'world'),
        };
      },
      1,
    );
    assertDistinct(
      `${what} entries`,
      entries.map(({ definitionId }) => definitionId),
    );
    return {
      id,
      maximumEncounters: readInteger(`${what} maximum`, value.maximumEncounters, 1),
      nothingWeight: readInteger(`${what} weight of nothing`, value.nothingWeight, 0),
      entries,
    };
  };

  #discovery(data: unknown, of: string): EncounterDiscovery {
    const what = `${of} discovery`;
    const value = readRecord(what, data);
    const kind = readOneOf(what, value.kind, [
      'tile',
      'presence',
      'conditions',
      'unlocked',
      'world-event',
    ]);
    if (kind === 'unlocked' || kind === 'world-event') return { kind };
    const conditions = this.#requirements(value.conditions, what, 'world');
    switch (kind) {
      case 'tile':
        return {
          kind,
          status: readOneOf(what, value.status, ['discovered', 'visible']),
          conditions,
        };
      case 'presence':
        return { kind, radius: readInteger(`${what} radius`, value.radius, 0), conditions };
      case 'conditions':
        return { kind, conditions };
    }
  }

  #stage(data: unknown, at: string): EncounterStageDefinition {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const choices = readList(
      `${at} choices`,
      value.choices,
      (choice, name) => this.#choice(choice, name),
      1,
    );
    if (choices.every(({ maximumAttempts }) => maximumAttempts !== null)) {
      invalid(`stage "${id}" needs a choice without a limit of attempts, or it can become a trap`);
    }
    return { id, description: readText(value.description, `${at}.description`), choices };
  }

  #choice(data: unknown, at: string): EncounterChoiceDefinition {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const what = `choice "${id}"`;
    return {
      id,
      title: readText(value.title, `${what} title`),
      description: readText(value.description, `${what} description`),
      requirements: this.#requirements(value.requirements, `${what} requirements`, 'choice'),
      actionPoints: readInteger(`${what} action points`, value.actionPoints, 0),
      cost: readNullable(`${what} cost`, value.cost, (cost, name) => this.#cost(cost, name)),
      risks: readList(`${what} risks`, value.risks, readText),
      maximumAttempts: readNullable(`${what} attempts`, value.maximumAttempts, (limit, name) =>
        readInteger(name, limit, 1),
      ),
      resolution: this.#resolution(value.resolution, what),
    };
  }

  #resolution(data: unknown, of: string): EncounterChoiceDefinition['resolution'] {
    const what = `${of} resolution`;
    const value = readRecord(what, data);
    const kind = readOneOf(what, value.kind, ['automatic', 'check']);
    if (kind === 'automatic')
      return { kind, outcome: this.#outcome(value.outcome, what, 'choice') };

    const check = readRecord(what, value.check);
    const situation = readList(`${what} situation`, check.situation, (each, name) => {
      const { modifier, professionIds } = readRecord(name, each);
      return {
        modifier: modifier as never,
        professionIds: readNullable(name, professionIds, (ids, list) =>
          readList(list, ids, (id, one) => this.#known('professions', id, one), 1),
        ),
      };
    });
    // Checks what belongs to checks, the die included.
    const { difficulty, policy, modifiers } = parseSkillCheckSpecification({
      checkId: what,
      dice: { count: 1, sides: 20 },
      difficulty: check.difficulty,
      modifiers: situation.map(({ modifier }) => modifier),
      policy: check.policy,
    });
    const written = readRecord(`${what} outcomes`, value.outcomes);
    const supported = supportedOutcomes(policy);
    const extra = Object.keys(written).find((key) => !supported.includes(key as CheckOutcome));
    if (extra !== undefined) invalid(`${what} has the outcome "${extra}", which cannot happen`);
    return {
      kind,
      check: {
        skillId: this.#known('skills', check.skillId, `${what} skill`),
        attributeId: readNullable(what, check.attributeId, (id, name) =>
          readOneOf(name, id, ATTRIBUTE_IDS),
        ),
        difficulty,
        policy,
        situation: situation.map(({ professionIds }, index) => ({
          modifier: modifiers[index] ?? invalid(what),
          professionIds,
        })),
      },
      outcomes: Object.fromEntries(
        CHECK_OUTCOMES.filter((outcome) => supported.includes(outcome)).map((outcome) => [
          outcome,
          this.#outcome(written[outcome], `${what} ${outcome}`, 'choice'),
        ]),
      ),
    };
  }

  #combat(data: unknown, at: string): EncounterCombatDefinition {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const outcomes = readRecord(`${at} outcomes`, value.outcomes);
    const outcome = (name: 'victory' | 'defeat' | 'withdrawal') =>
      this.#outcome(outcomes[name], `combat "${id}" ${name}`, 'combat');
    return {
      id,
      arenaId: readId(value.arenaId, `${at} arena`),
      enemyDefinitionIds: readList(`${at} enemies`, value.enemyDefinitionIds, readId, 1),
      outcomes: {
        victory: outcome('victory'),
        defeat: outcome('defeat'),
        withdrawal: outcome('withdrawal'),
      },
    };
  }

  #outcome(data: unknown, at: string, place: Place): EncounterOutcomeDefinition {
    const value = readRecord(at, data);
    const then = readRecord(`${at}.then`, value.then);
    const kind = readOneOf(`${at}.then`, then.kind, ['resolved', 'failed', 'stage', 'combat']);
    return {
      id: readContentId(value.id, `${at}.id`),
      narrative: readText(value.narrative, `${at}.narrative`),
      consequences: this.#consequences(value.consequences, at, place),
      then:
        kind === 'stage'
          ? { kind, stageId: readContentId(then.stageId, `${at} stage`) }
          : kind === 'combat'
            ? { kind, combatId: readContentId(then.combatId, `${at} combat`) }
            : { kind },
    };
  }

  #objective(data: unknown, at: string): QuestObjectiveDefinition {
    const value = readRecord(at, data);
    const id = readContentId(value.id, `${at}.id`);
    const goal = readRecord(`${at} goal`, value.goal);
    const kind = readOneOf(`${at} goal`, goal.kind, ['narrative', 'requirements']);
    const objective = {
      id,
      title: readText(value.title, `${at}.title`),
      description: readText(value.description, `${at}.description`),
      after: readList(`${at} after`, value.after, (each, name) => {
        const { objectiveId, status } = readRecord(name, each);
        return {
          objectiveId: readContentId(objectiveId, name),
          status: readOneOf(name, status, ['completed', 'failed']),
        };
      }),
    };
    if (kind === 'narrative') return { ...objective, goal: { kind } };
    const keep = readOneOf(`${at} keep`, goal.keep, ['once', 'while-met']);
    const requirements = this.#requirements(goal.requirements, `${at} requirements`, 'world', 1);
    // Those only change with the session and the world, so following them always comes to an end.
    const changesWithQuests = requirements
      .flatMap((each) => (each.kind === 'any' ? each.of : [each]))
      .some((each) => ['quest', 'objective', 'encounter'].includes(each.kind));
    if (keep === 'while-met' && changesWithQuests) {
      invalid(`objective "${id}": what happened in a story stays, so use "once"`);
    }
    return { ...objective, goal: { kind, requirements, keep } };
  }

  #requirements(data: unknown, at: string, place: 'choice' | 'world', minimum = 0) {
    return readList(
      at,
      data,
      (each, name): EncounterRequirement => {
        const value = readRecord(name, each);
        if (value.kind !== 'any') return this.#condition(value, name, place);
        return {
          kind: 'any',
          of: readList(name, value.of, (one, of) => this.#condition(one, of, place), 1),
        };
      },
      minimum,
    );
  }

  #condition(data: unknown, at: string, place: 'choice' | 'world'): EncounterCondition {
    const value = readRecord(at, data);
    const kind = readOneOf(at, value.kind, [
      'encounter',
      'quest',
      'objective',
      'building',
      'items',
      'characters-near',
      'tile-known',
      'skill',
      'fact',
    ]);
    switch (kind) {
      case 'encounter':
        return {
          kind,
          definitionId: readContentId(value.definitionId, at),
          outcomeIds: readNullable(at, value.outcomeIds, (ids, name) =>
            readList(name, ids, readContentId, 1),
          ),
          count: readInteger(`${at} count`, value.count, 1),
        };
      case 'quest':
        return {
          kind,
          questId: readContentId(value.questId, at),
          status: readOneOf(at, value.status, ['active', 'completed', 'failed']),
        };
      case 'objective':
        return {
          kind,
          questId: readContentId(value.questId, at),
          objectiveId: readContentId(value.objectiveId, at),
          status: readOneOf(at, value.status, ['completed', 'failed']),
        };
      case 'building':
        return {
          kind,
          definitionId: readId(value.definitionId, at),
          minimumLevel: readInteger(`${at} level`, value.minimumLevel, 1),
        };
      case 'items': {
        const holder = readOneOf(at, value.holder, ['character', 'party', 'storage']);
        if (holder === 'character' && place === 'world') invalid(`${at}: nobody acts here`);
        return { kind, holder, items: this.#items(value.items, at, 1) };
      }
      case 'characters-near':
        return {
          kind,
          coordinate: readCoordinate(value.coordinate, at),
          radius: readInteger(`${at} radius`, value.radius, 0),
          minimum: readInteger(`${at} minimum`, value.minimum, 1, PARTY_SIZE),
        };
      case 'tile-known':
        return { kind, coordinate: readCoordinate(value.coordinate, at) };
      case 'skill':
        if (place === 'world') invalid(`${at}: nobody acts here`);
        return {
          kind,
          skillId: this.#known('skills', value.skillId, at),
          minimum: readInteger(`${at} minimum`, value.minimum, 1),
        };
      case 'fact':
        return { kind, factId: readId(value.factId, at) };
    }
  }

  #consequences(data: unknown, of: string, place: Place): EncounterConsequence[] {
    return readList(`${of} consequences`, data, (each, at) => this.#consequence(each, at, place));
  }

  #consequence(data: unknown, at: string, place: Place): EncounterConsequence {
    const value = readRecord(at, data);
    const kind = readOneOf(at, value.kind, [
      'reveal-tiles',
      'unlock-encounter',
      'activate-quest',
      'fail-quest',
      'complete-objective',
      'fail-objective',
      'apply-effect',
      'remove-effect',
      'remove-own-effects',
      'change-health',
      'change-traversal',
      'end-own-traversal-changes',
      'reward',
      'pay',
    ]);
    const to = () => readTarget(value.to, at, place);
    switch (kind) {
      case 'reveal-tiles':
        return { kind, area: readArea(value.area, at) };
      case 'unlock-encounter':
        return { kind, definitionId: readContentId(value.definitionId, at) };
      case 'activate-quest':
      case 'fail-quest':
        return { kind, questId: readContentId(value.questId, at) };
      case 'complete-objective':
      case 'fail-objective':
        return {
          kind,
          questId: readContentId(value.questId, at),
          objectiveId: readContentId(value.objectiveId, at),
        };
      case 'apply-effect':
        return {
          kind,
          definitionId: readId(value.definitionId, at),
          to: to(),
          duration: readNullable(at, value.duration, (duration, name) => {
            const { clock, rounds } = readRecord(name, duration);
            return {
              // Encounters happen in the world. A combat has its own causes for its effects.
              clock: readOneOf(name, clock, ['world']),
              rounds: readInteger(name, rounds, 1),
            };
          }),
        };
      case 'remove-effect':
        return { kind, definitionId: readId(value.definitionId, at), to: to() };
      case 'change-health':
        return { kind, to: to(), amount: readChange(at, value.amount) };
      case 'change-traversal':
        return {
          kind,
          area: readArea(value.area, at),
          effect: parseTraversalEffect(value.effect),
          rounds: readNullable(at, value.rounds, (rounds, name) => readInteger(name, rounds, 1)),
        };
      case 'remove-own-effects':
      case 'end-own-traversal-changes':
        return { kind };
      case 'reward': {
        if (place === 'world') invalid(`${at}: nobody is there to receive a reward`);
        const reward = readRecord(at, value.reward);
        return {
          kind,
          reward: {
            ...this.#reward(reward, at),
            recipient: readOneOf(at, reward.recipient, ['chosen', 'each-participant']),
          },
        };
      }
      case 'pay': {
        const policy = readOneOf(at, value.policy, ['required', 'available']);
        if (place === 'world') invalid(`${at}: nobody is there to pay`);
        // The end of a combat is a fact that nobody can refuse.
        if (place === 'combat' && policy === 'required') invalid(`${at}: use "available"`);
        return { kind, policy, cost: this.#cost(value.cost, at) };
      }
    }
  }

  #reward(data: unknown, at: string) {
    const value = readRecord(at, data);
    const reward = {
      id: readContentId(value.id, `${at}.id`),
      items: this.#items(value.items, at),
      drachmas: readInteger(`${at} drachmas`, value.drachmas, 0),
    };
    if (reward.items.length === 0 && reward.drachmas === 0) invalid(`${at} gives nothing`);
    return reward;
  }

  #cost(data: unknown, at: string): EncounterCost {
    const value = readRecord(at, data);
    const items = this.#items(value.items, at);
    for (const { itemId } of items) {
      if (getItemDefinition(this.#references.items, itemId).stackLimit === null) {
        invalid(`${at}: "${itemId}" does not stack, so a cost cannot say which one is meant`);
      }
    }
    return {
      source: readOneOf(at, value.source, ['inventory', 'storage']),
      items,
      drachmas: readInteger(`${at} drachmas`, value.drachmas, 0),
    };
  }

  #items(data: unknown, of: string, minimum = 0): EncounterItemAmount[] {
    const items = readList(
      `${of} items`,
      data,
      (each, at) => {
        const { itemId, quantity } = readRecord(at, each);
        return {
          itemId: getItemDefinition(this.#references.items, readText(itemId, at)).id,
          quantity: readInteger(`${at} quantity`, quantity, 1),
        };
      },
      minimum,
    );
    assertDistinct(
      `${of} items`,
      items.map(({ itemId }) => itemId),
    );
    return items;
  }

  #known(what: 'skills' | 'professions', data: unknown, at: string): string {
    const id = readText(data, at);
    return this.#references.characters[what].has(id) ? id : invalid(`${at}: unknown "${id}"`);
  }
}

const texts = ({ title, description, tags }: Record<string, unknown>, what: string) => ({
  title: readText(title, `${what} title`),
  description: readText(description, `${what} description`),
  tags: readList(`${what} tags`, tags, readContentId),
});

function readTarget(data: unknown, at: string, place: Place): EncounterTarget {
  const to = readOneOf(at, data, ['actor', 'performer', 'participants', 'party']);
  return place === 'world' && to !== 'party' ? invalid(`${at}: nobody acts here`) : to;
}

function readArea(data: unknown, at: string) {
  const { origin, coordinates } = readRecord(at, data);
  return {
    origin: readOneOf(at, origin, ['board', 'encounter']),
    coordinates: readCoordinates(coordinates, at),
  };
}

function assertNoOwnTiles(consequences: readonly EncounterConsequence[], what: string): void {
  const usesOwn = consequences.some((each) => 'area' in each && each.area.origin === 'encounter');
  if (usesOwn) invalid(`${what} has no tile of its own for its areas`);
}

const idsOf = (values: readonly { readonly id: string }[]) => values.map(({ id }) => id);

function byId<T extends { readonly id: string }>(what: string, values: readonly T[]) {
  assertDistinct(what, idsOf(values));
  return new Map(values.map((value) => [value.id, value]));
}
