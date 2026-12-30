import { explorationStatus, hasHexTile } from '../board/index.js';
import type { CharacterId, HumanPlayerId } from '../characters/index.js';
import type { ChangeTraversalRequest, IntegrationRequest } from '../integration/index.js';
import type { ItemEntry } from '../inventory/index.js';
import {
  checkSpecification,
  deliverReward,
  payForAction,
  payItemCost,
  resolveCheck,
  runCommand,
  worldClock,
  type CommandAuthority,
  type GameSession,
} from '../session/index.js';
import { refuse as refuseAsSession } from '../session/transitions.js';
import { calculateOutcomeProbabilities, type CheckOutcome } from '../skill-checks/index.js';
import { craftedItems } from './catalog.js';
import { checkOf, effectiveCost, joinMaterials, shareOf } from './costs.js';
import type {
  BuildingLevel,
  ConstructionCost,
  ConstructionMaterial,
  ConstructionPlan,
  CraftingOutcome,
} from './definitions.js';
import {
  constructionFacilities,
  blockKey,
  blockOf,
  checkedPlace,
  definitionOf,
  inspectBuilding,
  isAtSettlement,
  isInReach,
  levelOf,
  occupiedPlaces,
  placeKey,
  planOf,
  suitsPlace,
  upgradeOf,
} from './state.js';
import type {
  Building,
  ConstructionCommand,
  ConstructionContext,
  ConstructionEvent,
  ConstructionProject,
  ConstructionRefusal,
  ConstructionRefusalReason,
  ConstructionRules,
  ConstructionState,
  ConstructionTask,
  ConstructionTransition,
} from './types.js';

/** What every step of a command needs. Steps pass on a changed copy. */
interface Scope {
  readonly state: ConstructionState;
  readonly session: GameSession;
  readonly playerId: HumanPlayerId;
  readonly characterId: CharacterId;
  readonly rules: ConstructionRules;
  readonly context: ConstructionContext;
}

type Source = 'inventory' | 'storage';
type BuildingTask = Extract<ConstructionTask, { readonly kind: 'building' }>;

const refuse = (reason: ConstructionRefusalReason): ConstructionRefusal => ({ ok: false, reason });

/**
 * Carries out a command completely, or refuses it and changes nothing: no state, items, points or
 * random numbers. The requests of the result still have to be carried out.
 *
 * @throws RangeError when the command or the content is malformed. Nothing changes then either.
 */
export const executeConstructionCommand = (
  state: ConstructionState,
  session: GameSession,
  command: ConstructionCommand,
  authority: CommandAuthority,
  rules: ConstructionRules,
  context: ConstructionContext,
): ConstructionTransition =>
  runCommand<ConstructionTransition>(session, authority, (current) => {
    const { characterId } = command;
    const { playerId } = authority;
    // Whose turn it is comes before anything about the command.
    const turn = payForAction(current, { playerId, characterId });
    if (!turn.ok) return turn;
    return stepOf({ state, session: turn.session, playerId, characterId, rules, context }, command);
  });

function stepOf(scope: Scope, command: ConstructionCommand): ConstructionTransition {
  const { state, characterId, rules } = scope;
  switch (command.type) {
    case 'start-crafting': {
      const { recipeId, source } = command;
      if (!rules.catalog.recipes.has(recipeId)) return refuse('unknown-recipe');
      return start(scope, { kind: 'crafting', recipeId, crafterId: characterId }, source);
    }
    case 'start-building':
      return startBuilding(scope, command);
    case 'start-upgrade': {
      const { buildingId, source } = command;
      const inspection = inspectBuilding(state, buildingId, rules.catalog);
      if (!inspection) return refuse('unknown-building');
      if (inspection.upgrade) return refuse('project-in-progress');
      if (!inspection.nextLevel) return refuse('no-further-level');
      const { building } = inspection;
      return start(scope, { kind: 'building', ...building, level: building.level + 1 }, source);
    }
    case 'work-on-project': {
      const project = state.projects.find(({ projectId }) => projectId === command.projectId);
      return project ? work(scope, project, command.source, null) : refuse('unknown-project');
    }
    case 'cancel-project':
      return cancel(scope, command.projectId);
    case 'demolish-building':
      return demolish(scope, command.buildingId);
    default:
      // The types rule this out, but a command can come from JSON.
      throw new RangeError(`Unknown command ${JSON.stringify(command satisfies never)}`);
  }
}

function startBuilding(
  scope: Scope,
  command: Extract<ConstructionCommand, { readonly type: 'start-building' }>,
): ConstructionTransition {
  const { state, session, rules } = scope;
  const { definitionId, source } = command;
  const definition = rules.catalog.buildings.get(definitionId);
  if (!definition) return refuse('unknown-building');
  const place = checkedPlace(command.place);
  if (place.kind !== definition.placement) return refuse('wrong-placement');
  if (place.kind === 'settlement') {
    if (!rules.catalog.sites.has(place.siteId)) return refuse('unknown-site');
  } else {
    if (!hasHexTile(session.board, place.coordinate)) return refuseAsSession('tile-not-on-board');
    if (explorationStatus(session.exploration, place.coordinate) === 'unknown') {
      return refuseAsSession('tile-not-discovered');
    }
  }
  if (!suitsPlace(definition, place, session, rules.catalog)) return refuse('unsuitable-place');

  const occupied = occupiedPlaces(state);
  if (occupied.some((each) => placeKey(each.place) === placeKey(place))) {
    return refuse('place-occupied');
  }
  // One that is being built counts too. Otherwise two could be completed.
  const isTemple = (id: string) => definitionOf(rules.catalog, id).category === 'temple';
  if (isTemple(definitionId) && occupied.some((each) => isTemple(each.definitionId))) {
    return refuse('temple-exists');
  }
  const buildingId = `building-${state.projectCount + 1}`;
  return start(scope, { kind: 'building', buildingId, definitionId, place, level: 1 }, source);
}

/** Pays for a new project and does its first session. */
function start(scope: Scope, task: ConstructionTask, source: Source): ConstructionTransition {
  const { state, session, characterId, rules, context } = scope;
  const key = blockKey(blockOf(task));
  if (state.blocked.some((block) => blockKey(block) === key)) return refuse('reattempt-blocked');

  const plan = planOf(rules.catalog, task);
  const cost = effectiveCost(session, characterId, plan, plan.cost, rules, context);
  const projectCount = state.projectCount + 1;
  const projectId = `project-${projectCount}`;
  const project: ConstructionProject = {
    projectId,
    task,
    paid: cost.materials,
    sessions: 0,
    attempts: 0,
    lastWork: { round: worldClock(session).elapsedRounds, sessions: 0 },
  };
  const started: Scope = {
    ...scope,
    state: { ...state, projectCount, projects: [...state.projects, project] },
  };
  return work(started, project, source, cost);
}

/**
 * One session of work, after paying for the project if it is new. The last session makes the check.
 *
 * @param initialCost Null when the project was paid before.
 */
function work(
  scope: Scope,
  project: ConstructionProject,
  source: Source,
  initialCost: ConstructionCost | null,
): ConstructionTransition {
  const { state, session, playerId, characterId, rules, context } = scope;
  const { projectId, task } = project;
  const plan = planOf(rules.catalog, task);
  const { sessions: needed, sessionsPerRound, actionPoints } = plan.work;

  const refusal = checkPlace(scope, task);
  if (refusal) return refusal;
  const available = constructionFacilities(state, session, characterId, rules, context);
  const facilities = plan.facilities.filter((facility) => !available.has(facility));
  if (facilities.length > 0) return { ok: false, reason: 'missing-facilities', facilities };

  const round = worldClock(session).elapsedRounds;
  const inRound = project.lastWork.round === round ? project.lastWork.sessions : 0;
  if (sessionsPerRound !== null && inRound >= sessionsPerRound) {
    return refuse('round-limit-reached');
  }

  const acted = payForAction(session, { playerId, characterId, cost: { action: actionPoints } });
  if (!acted.ok) return acted;
  let current = acted.session;
  const events: ConstructionEvent[] = [...acted.events];
  if (initialCost) {
    const paid = pay(scope, current, task, source, initialCost);
    if (!paid.ok) return paid;
    current = paid.session;
    events.push(...paid.events, { type: 'construction-started', projectId, task, characterId });
  }

  const sessions = project.sessions + 1;
  const worked: ConstructionProject = {
    ...project,
    sessions,
    lastWork: { round, sessions: inRound + 1 },
  };
  const advanced: ConstructionEvent = {
    type: 'construction-advanced',
    projectId,
    task,
    characterId,
    sessions,
    sessionsNeeded: needed,
  };
  const next: Scope = { ...scope, session: current, state: withProject(state, worked) };
  if (sessions < needed) {
    return {
      ok: true,
      session: current,
      state: next.state,
      events: [...events, advanced],
      requests: [],
    };
  }

  const check = checkOf(plan, characterId, `${projectId}:${project.attempts + 1}`);
  const { supportedOutcomes, rollsByOutcome } = calculateOutcomeProbabilities(
    checkSpecification(current, check, rules.session),
  );
  // Whatever the roll can be has to work, so that nothing is refused after it.
  for (const outcome of supportedOutcomes) {
    if (rollsByOutcome[outcome] === 0) continue;
    const trial = conclude(next, worked, plan, outcome, source);
    if (!trial.ok) return trial;
  }
  const checked = resolveCheck(current, check, rules.session);
  const { outcome } = checked.result;
  const concluded = conclude({ ...next, session: checked.session }, worked, plan, outcome, source);
  if (!concluded.ok) return concluded;
  return { ...concluded, events: [...events, advanced, ...checked.events, ...concluded.events] };
}

/** Everything that follows from an outcome. Rolls nothing. */
function conclude(
  scope: Scope,
  project: ConstructionProject,
  plan: ConstructionPlan,
  outcome: CheckOutcome,
  source: Source,
): ConstructionTransition {
  const { state, characterId, rules, context } = scope;
  const { projectId, task } = project;
  const consequence: CraftingOutcome | undefined = plan.outcomes[outcome];
  if (!consequence) throw new RangeError(`"${projectId}" has no consequence for ${outcome}`);
  const { result, additionalCost, returnedPercent = 0, effects = [], outputs = [] } = consequence;
  const { recoveryIds = [] } = consequence;

  const extra = effectiveCost(
    scope.session,
    characterId,
    plan,
    additionalCost ?? { materials: [] },
    rules,
    context,
  );
  const settled = pay(scope, scope.session, task, source, extra);
  if (!settled.ok) return settled;
  const paid = joinMaterials(project.paid, extra.materials);
  const attempts = project.attempts + 1;
  const events: ConstructionEvent[] = [
    ...settled.events,
    {
      type: 'construction-resolved',
      projectId,
      task,
      characterId,
      outcome,
      result,
      essential: plan.essential,
      recoveryIds,
    },
  ];
  const requests: IntegrationRequest[] = effects.map(({ definitionId, rounds }, index) => ({
    type: 'apply-effect',
    effectId: `construction:${projectId}:${attempts}:${index + 1}`,
    definitionId,
    subject: { kind: 'character', characterId },
    cause: { system: 'construction', id: projectId },
    duration: rounds === null ? null : { clock: 'world', rounds },
  }));

  if (result.kind === 'continue') {
    const sessions = plan.work.sessions - result.sessions;
    const continued = withProject(state, { ...project, paid, attempts, sessions });
    return { ok: true, session: settled.session, state: continued, events, requests };
  }

  const delivered = deliver(scope, settled.session, projectId, [
    ...craftedItems(outputs, rules.session.items, `construction:${projectId}`),
    ...stacks(shareOf(paid, returnedPercent)),
  ]);
  events.push(...delivered.events);
  const over = withoutProject(state, projectId);
  const success = { ok: true, session: delivered.session, events, requests } as const;
  if (result.kind === 'end') {
    const blocked = result.reattempt ? over.blocked : [...over.blocked, blockOf(task)];
    return { ...success, state: { ...over, blocked } };
  }
  if (task.kind === 'crafting') return { ...success, state: over };

  const { buildingId, definitionId, place, level } = task;
  const building: Building = { buildingId, definitionId, place, level };
  const others = over.buildings.filter((each) => each.buildingId !== buildingId);
  return {
    ...success,
    state: { ...over, buildings: [...others, building] },
    events: [...events, { type: 'building-completed', ...building }],
    requests: [...requests, ...traversalRequests(task, rules)],
  };
}

/** Opens or blocks the tile of a structure, and ends what its previous level did. */
function traversalRequests(
  { buildingId, definitionId, place, level }: BuildingTask,
  { catalog }: ConstructionRules,
): IntegrationRequest[] {
  if (place.kind !== 'field') return [];
  const definition = definitionOf(catalog, definitionId);
  const { traversal } = levelOf(definition, level);
  const previous: BuildingLevel | null = level > 1 ? levelOf(definition, level - 1) : null;
  const cause = { system: 'construction', id: buildingId } as const;
  const requests: IntegrationRequest[] = [];
  if (previous?.traversal) requests.push({ type: 'end-traversal-changes', cause });
  if (traversal) {
    const change: ChangeTraversalRequest = {
      type: 'change-traversal',
      changeId: `construction:${buildingId}:${level}`,
      cause,
      coordinates: [place.coordinate],
      effect: traversal,
      rounds: null,
    };
    requests.push(change);
  }
  return requests;
}

function cancel(scope: Scope, projectId: string): ConstructionTransition {
  const { state, session, characterId, rules } = scope;
  const project = state.projects.find((each) => each.projectId === projectId);
  if (!project) return refuse('unknown-project');
  const { task, paid } = project;
  const refusal = checkPlace(scope, task);
  if (refusal) return refusal;
  const returned = stacks(shareOf(paid, rules.cancelReturnPercent));
  const delivered = deliver(scope, session, projectId, returned);
  return {
    ok: true,
    session: delivered.session,
    state: withoutProject(state, projectId),
    events: [{ type: 'construction-canceled', projectId, task, characterId }, ...delivered.events],
    requests: [],
  };
}

function demolish(scope: Scope, buildingId: string): ConstructionTransition {
  const { state, session, playerId, characterId, rules, context } = scope;
  const inspection = inspectBuilding(state, buildingId, rules.catalog);
  if (!inspection) return refuse('unknown-building');
  const { building, definition, level } = inspection;
  const { definitionId, place } = building;
  if (!definition.demolition) return refuse('not-demolishable');
  if (!isInReach(session, characterId, place, rules)) return refuse(outOfReach(place));
  if (upgradeOf(state, buildingId)) return refuse('project-in-progress');
  if (context.approvedDemolitionId !== buildingId) return refuse('demolition-not-approved');
  const { actionPoints } = definition.demolition;
  const acted = payForAction(session, { playerId, characterId, cost: { action: actionPoints } });
  if (!acted.ok) return acted;
  return {
    ok: true,
    session: acted.session,
    state: { ...state, buildings: state.buildings.filter((each) => each !== building) },
    events: [...acted.events, { type: 'building-demolished', buildingId, definitionId, place }],
    requests: level.traversal
      ? [{ type: 'end-traversal-changes', cause: { system: 'construction', id: buildingId } }]
      : [],
  };
}

/** Null when the character may work on this where they are. */
function checkPlace(
  { session, characterId, rules }: Scope,
  task: ConstructionTask,
): ConstructionRefusal | null {
  if (task.kind === 'building') {
    const { place } = task;
    return isInReach(session, characterId, place, rules) ? null : refuse(outOfReach(place));
  }
  if (task.crafterId !== characterId) return refuse('not-the-crafter');
  const isAnywhere = rules.catalog.recipes.get(task.recipeId)?.location === 'anywhere';
  return isAnywhere || isAtSettlement(session, characterId) ? null : refuse('not-at-settlement');
}

const outOfReach = ({ kind }: Building['place']) =>
  kind === 'settlement' ? 'not-at-settlement' : 'out-of-reach';

function pay(
  { characterId, context }: Scope,
  session: GameSession,
  task: ConstructionTask,
  source: Source,
  { materials, drachmas = 0 }: ConstructionCost,
) {
  if (materials.length === 0 && drachmas === 0) return { ok: true, session, events: [] } as const;
  // Not a comparison with 'storage': an unknown source must not get around the approval.
  if (source !== 'inventory' && materials.length > 0) {
    // Materials for the field have to be carried there: GDD section 10.
    if (task.kind === 'building' && task.place.kind === 'field') {
      return refuse('storage-not-available');
    }
    if (!context.storageSpendingApproved) return refuse('storage-not-approved');
  }
  return payItemCost(session, {
    characterId,
    source: materials.length > 0 ? source : 'inventory',
    cost: { items: stacks(materials), drachmas },
  });
}

/** A project is over when it delivers, so its identifier names one reward. */
const deliver = (
  { characterId, rules }: Scope,
  session: GameSession,
  projectId: string,
  items: readonly ItemEntry[],
) =>
  items.length === 0
    ? { session, events: [] }
    : deliverReward(
        session,
        { rewardId: `construction:${projectId}`, characterId, items },
        rules.session,
      );

const stacks = (materials: readonly ConstructionMaterial[]): ItemEntry[] =>
  materials.map(({ itemId, quantity }) => ({ kind: 'stack', itemId, quantity }));

const withProject = (
  state: ConstructionState,
  project: ConstructionProject,
): ConstructionState => ({
  ...state,
  projects: state.projects.map((each) => (each.projectId === project.projectId ? project : each)),
});

const withoutProject = (state: ConstructionState, projectId: string): ConstructionState => ({
  ...state,
  projects: state.projects.filter((each) => each.projectId !== projectId),
});
