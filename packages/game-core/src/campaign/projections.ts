import {
  findReachableTiles,
  hexKey,
  tilesInRadius,
  type HexCoordinate,
  type ReachableTile,
} from '../board/index.js';
import {
  getPartyCharacter,
  partyLevel,
  type CharacterId,
  type CharacterStatisticsView,
  type HumanPlayerId,
  type ProfessionId,
} from '../characters/index.js';
import {
  combatAbilities,
  combatBoard,
  previewCombatAbility,
  reachableCombatTiles,
  type CombatAbilityOption,
  type CombatAbilityPreview,
  type CombatAbilityUse,
  type CombatRefusal,
} from '../combat/index.js';
import { createCombatants } from '../combat/scene.js';
import {
  executeConstructionCommand,
  inspectBuilding,
  previewConstruction,
  type BuildingInspection,
  type ConstructionCommand,
  type ConstructionPreview,
  type ConstructionProject,
  type ConstructionRefusal,
} from '../construction/index.js';
import { describeDivine, type DivineView } from '../divine/index.js';
import type { EffectCategory, RecoveryProcedure } from '../effects/index.js';
import { effectUnits } from '../effects/instances.js';
import { characterState, isSameSubject } from '../effects/state.js';
import {
  inspectEncounter,
  type EncounterParticipation,
  type EncounterView,
  type QuestInstance,
} from '../encounters/index.js';
import { getQuestDefinition } from '../encounters/catalog.js';
import type {
  BuildingPlace,
  Cause,
  CharacterCondition,
  EffectSubject,
} from '../integration/index.js';
import type { CharacterInventory } from '../inventory/index.js';
import {
  cachesAt,
  characterStatistics,
  knownBoard,
  planMovement,
  worldClock,
  type ItemCache,
  type MovementPlan,
} from '../session/index.js';
import { ofCharacter } from '../session/transitions.js';
import {
  activeTurn,
  currentParticipant,
  remainingRounds,
  type TurnBudgets,
  type TurnParticipantId,
  type TurnSlot,
} from '../turns/index.js';
import { campaignCommandRefusal } from './commands.js';
import {
  campaignCombatContext,
  campaignConstructionContext,
  campaignConstructionRules,
  campaignDivinePlaces,
  campaignEffectsOn,
  campaignEncounterContext,
  campaignSessionRules,
} from './contexts.js';
import {
  approvalRequirement,
  approvalsNeeded,
  findProposal,
  isProposalApproved,
  isProposalCurrent,
} from './proposals.js';
import type {
  ApprovalRequirement,
  CampaignCommand,
  CampaignProposal,
  CampaignProposalOperation,
  CampaignRefusal,
  CampaignRules,
  CampaignState,
} from './types.js';

/*
 * What interfaces may show. Every function calculates its answer from one campaign, changes nothing
 * and rolls nothing. None of it is stored, and none of it is a rule: commands ask their own.
 */

export interface CampaignOverview {
  readonly scenarioId: string;
  /** For the `expectedRevision` of the next command. */
  readonly revision: number;
  readonly mode: 'exploration' | 'combat';
  readonly level: number;
  /** Completed rounds of the world. */
  readonly worldRounds: number;
  /** Of the mode. 0 before the first one. */
  readonly round: number;
  readonly phase: 'between-rounds' | 'awaiting-turn' | 'turn-active';
  /** Whose turn it is. A character or an enemy, or null between rounds. */
  readonly participantId: TurnParticipantId | null;
  /** Whoever controls that character. Null for enemies and between rounds. */
  readonly playerId: HumanPlayerId | null;
  /** Null before the turn starts. */
  readonly budgets: TurnBudgets | null;
  /** In the order in which they act. */
  readonly order: readonly TurnSlot[];
}

export function describeCampaign({ session, combat }: CampaignState): CampaignOverview {
  const { ownership, party, revision, scenarioId } = session;
  const turns =
    combat?.turns ??
    (session.turns.context === 'exploration' ? session.turns : session.turns.exploration);
  const participantId = currentParticipant(turns) ?? null;
  const owner =
    participantId !== null && Object.hasOwn(ownership.owners, participantId)
      ? ownership.owners[participantId]
      : undefined;
  return {
    scenarioId,
    revision,
    mode: combat ? 'combat' : 'exploration',
    level: partyLevel(party),
    worldRounds: worldClock(session).elapsedRounds,
    round: turns.round,
    phase: turns.phase.status,
    participantId,
    playerId: owner ?? null,
    budgets: activeTurn(turns)?.budgets ?? null,
    order: turns.participants,
  };
}

export interface CampaignEffectView {
  readonly definitionId: string;
  readonly name: string;
  readonly category: EffectCategory;
  readonly stacks: number;
  /** The clock tells which rounds are meant. Null until it is removed. */
  readonly remaining: { readonly clock: 'world' | 'combat'; readonly rounds: number } | null;
  readonly cause: Cause;
  /** To treat it with a recovery. */
  readonly effectId: string;
}

export interface CampaignCharacterView {
  readonly characterId: CharacterId;
  readonly name: string;
  readonly professionId: ProfessionId;
  readonly playerId: HumanPlayerId;
  /** On the overworld, also during a combat. */
  readonly position: HexCoordinate;
  readonly condition: CharacterCondition;
  readonly isStabilized: boolean;
  /** Rounds in which a downed character can still be rescued. Null without a limit. */
  readonly rescueRounds: number | null;
  readonly canAct: boolean;
  readonly canMove: boolean;
  readonly fatigue: number;
  /** With every modifier: equipment, effects and gods. Includes the health. */
  readonly statistics: CharacterStatisticsView;
  readonly effects: readonly CampaignEffectView[];
  readonly inventory: CharacterInventory;
}

export function describeCampaignParty(
  campaign: CampaignState,
  rules: CampaignRules,
): readonly CampaignCharacterView[] {
  const { session, effects } = campaign;
  const sessionRules = campaignSessionRules(campaign, rules);
  const effectsOn = campaignEffectsOn(campaign, rules);
  return session.party.characters.map(({ id, name, professionId }) => {
    const subject = { kind: 'character', characterId: id } as const;
    const { condition, canAct, canMove } = effectsOn(subject);
    const { lost, fatigue } = characterState(effects, id);
    return {
      characterId: id,
      name,
      professionId,
      playerId: ofCharacter(session.ownership.owners, id),
      position: ofCharacter(session.positions, id),
      condition,
      isStabilized: lost?.stabilized ?? false,
      rescueRounds: lost?.rescue ? roundsLeft(campaign, lost.rescue) : null,
      canAct,
      canMove,
      fatigue,
      statistics: characterStatistics(session, id, sessionRules),
      effects: effectViews(campaign, subject, rules),
      inventory: ofCharacter(session.inventories, id),
    };
  });
}

type Duration = Parameters<typeof remainingRounds>[0];

const roundsLeft = ({ session, combat }: CampaignState, duration: Duration): number =>
  remainingRounds(
    duration,
    duration.clock === 'combat' && combat ? combat.turns.clock : worldClock(session),
  );

function effectViews(
  campaign: CampaignState,
  subject: EffectSubject,
  rules: CampaignRules,
): readonly CampaignEffectView[] {
  const own = campaign.effects.effects.filter((effect) => isSameSubject(effect.subject, subject));
  return effectUnits(own, rules.effects).map(({ definition, instances, stacks }) => {
    const [first] = instances;
    const { stacking } = definition;
    const isLatest = 'refresh' in stacking && stacking.refresh === 'latest';
    const counting = isLatest ? instances.slice(-1) : instances;
    const durations = counting.flatMap(({ duration }) => (duration ? [duration] : []));
    const ends = durations.map((duration) => ({
      clock: duration.clock,
      rounds: roundsLeft(campaign, duration),
    }));
    // The last one to end decides. One without a duration never does.
    const last = ends.reduce<(typeof ends)[number] | null>(
      (latest, each) => (latest && latest.rounds >= each.rounds ? latest : each),
      null,
    );
    return {
      definitionId: definition.id,
      name: definition.name,
      category: definition.category,
      stacks,
      remaining: durations.length < counting.length ? null : last,
      cause: first.cause,
      effectId: first.effectId,
    };
  });
}

export interface CampaignExplorationView {
  /** Where the character whose turn it is can go with the points that are left, and the cost. */
  readonly reachable: readonly ReachableTile[];
  /** What lies where that character is. */
  readonly caches: readonly ItemCache[];
}

/** Null during a combat, or when no turn is active. Never tells about undiscovered tiles. */
export function describeExploration(
  campaign: CampaignState,
  rules: CampaignRules,
): CampaignExplorationView | null {
  const { session } = campaign;
  if (session.turns.context !== 'exploration') return null;
  const turn = activeTurn(session.turns);
  if (!turn) return null;
  const { participantId, budgets } = turn;
  const position = ofCharacter(session.positions, participantId);
  const { canMove } = campaignEffectsOn(
    campaign,
    rules,
  )({ kind: 'character', characterId: participantId });
  return {
    reachable: canMove
      ? findReachableTiles(knownBoard(session), position, budgets.movement.remaining)
      : [],
    caches: cachesAt(session, position),
  };
}

/** The way that a move would take. The points and the turn are checked by the command. */
export const previewCampaignMovement = (
  { session }: CampaignState,
  characterId: CharacterId,
  destination: HexCoordinate,
): MovementPlan => planMovement(session, characterId, destination);

export interface CampaignCombatantView {
  readonly participantId: TurnParticipantId;
  readonly side: 'characters' | 'enemies';
  readonly name: string;
  /** The kind of enemy. Null for characters. */
  readonly definitionId: string | null;
  /** In the arena. */
  readonly position: HexCoordinate;
  /** `gone` is a defeated enemy or an incapacitated character. */
  readonly condition: 'able' | 'downed' | 'gone';
  readonly health: number;
  readonly maximumHealth: number;
  readonly effects: readonly CampaignEffectView[];
}

export interface CampaignCombatView {
  readonly combatId: string;
  readonly arenaId: string;
  readonly cause: Cause;
  readonly combatants: readonly CampaignCombatantView[];
  /** Whether `advance-enemy` is what happens next. */
  readonly isEnemyTurn: boolean;
  /** Of whoever has the turn. Empty for enemies. */
  readonly reachable: readonly ReachableTile[];
  readonly abilities: readonly (CombatAbilityOption & { readonly name: string })[];
}

/** Null while exploring. The board of the arena is `combatBoard(campaign.combat)`. */
export function describeCampaignCombat(
  campaign: CampaignState,
  rules: CampaignRules,
): CampaignCombatView | null {
  const { session, combat } = campaign;
  if (!combat) return null;
  const context = campaignCombatContext(campaign, rules);
  const { catalog } = context;
  const { combatId, arenaId, cause, enemies, turns, characterIds } = combat;
  const current = currentParticipant(turns);
  const actorId = current !== undefined && characterIds.includes(current) ? current : null;
  return {
    combatId,
    arenaId,
    cause,
    combatants: createCombatants(session, combat, context).map(
      ({ participantId, side, subject, position, condition, statistics }) => {
        const enemy = enemies.find((each) => each.participantId === participantId);
        return {
          participantId,
          side,
          name: enemy
            ? (catalog.enemies.get(enemy.definitionId)?.name ?? enemy.definitionId)
            : getPartyCharacter(session.party, participantId).name,
          definitionId: enemy?.definitionId ?? null,
          position,
          condition,
          health: statistics.currentHealth,
          maximumHealth: statistics.maximumHealth,
          effects: effectViews(campaign, subject, rules),
        };
      },
    ),
    isEnemyTurn: current != null && actorId === null,
    reachable: actorId === null ? [] : reachableCombatTiles(session, combat, actorId, context),
    abilities:
      actorId === null
        ? []
        : combatAbilities(session, combat, actorId, context).map((option) => ({
            ...option,
            name: catalog.abilities.get(option.abilityId)?.name ?? option.abilityId,
          })),
  };
}

/** What an ability would do to whom, with its chances. Null while exploring. */
export const previewCampaignAbility = (
  campaign: CampaignState,
  use: CombatAbilityUse,
  rules: CampaignRules,
): CombatAbilityPreview | CombatRefusal | null =>
  campaign.combat &&
  previewCombatAbility(
    campaign.session,
    campaign.combat,
    use,
    campaignCombatContext(campaign, rules),
  );

/** Whoever chooses also makes the check and gets the reward, unless told otherwise. */
export type CampaignParticipation = Pick<EncounterParticipation, 'characterId'> &
  Partial<EncounterParticipation>;

/** The encounters that the party knows, as these characters could answer them now. */
export function describeCampaignEncounters(
  campaign: CampaignState,
  {
    characterId,
    performerId = characterId,
    recipientId = characterId,
    participantIds = [...new Set([characterId, performerId, recipientId])],
  }: CampaignParticipation,
  rules: CampaignRules,
): readonly EncounterView[] {
  const { encounters, session } = campaign;
  const context = campaignEncounterContext(campaign, rules, characterId);
  return encounters.encounters.flatMap(({ encounterId }) => {
    const request = { encounterId, characterId, performerId, recipientId, participantIds };
    return inspectEncounter(encounters, session, request, context) ?? [];
  });
}

export interface CampaignQuestView {
  readonly questId: string;
  readonly line: 'main' | 'side';
  readonly title: string;
  readonly description: string;
  readonly status: Exclude<QuestInstance['status'], 'unavailable'>;
  /** Null without a deadline. */
  readonly remainingRounds: number | null;
  /** Those that are open or over. The others are not known yet. */
  readonly objectives: readonly {
    readonly objectiveId: string;
    readonly title: string;
    readonly description: string;
    readonly status: 'active' | 'completed' | 'failed';
  }[];
  readonly rewardsDue: readonly string[];
}

/** The journal: every quest that the party knows. */
export function describeCampaignQuests(
  { encounters, session }: CampaignState,
  rules: CampaignRules,
): readonly CampaignQuestView[] {
  const clock = worldClock(session);
  return encounters.quests.flatMap(({ questId, status, objectives, deadline, rewards }) => {
    if (status === 'unavailable') return [];
    const definition = getQuestDefinition(rules.encounters.catalog, questId);
    return [
      {
        questId,
        line: definition.line,
        title: definition.title,
        description: definition.description,
        status,
        remainingRounds: deadline && remainingRounds(deadline, clock),
        objectives: objectives.flatMap(({ objectiveId, status: progress }) => {
          const objective = definition.objectives.find(({ id }) => id === objectiveId);
          if (!objective || progress === 'locked') return [];
          const { title, description } = objective;
          return [{ objectiveId, title, description, status: progress }];
        }),
        rewardsDue: rewards.filter(({ delivery }) => !delivery).map(({ rewardId }) => rewardId),
      },
    ];
  });
}

export interface CampaignConstructionOption extends ConstructionPreview {
  /** What to send. */
  readonly command: ConstructionCommand;
  readonly name: string;
  /** Why the construction system would refuse it, even with every approval. Null if it would not. */
  readonly obstacle: ConstructionRefusal | null;
  /** Null when nobody has to agree. */
  readonly approval: {
    readonly requirement: ApprovalRequirement;
    /** Null when the players have not been asked. */
    readonly proposalId: string | null;
    readonly isApproved: boolean;
  } | null;
}

export interface CampaignConstructionView {
  readonly buildings: readonly BuildingInspection[];
  readonly projects: readonly ConstructionProject[];
  readonly recipes: readonly CampaignConstructionOption[];
  /** One for each building and place that could take it. */
  readonly newBuildings: readonly CampaignConstructionOption[];
  readonly upgrades: readonly CampaignConstructionOption[];
}

/** What this character could make now, what it costs them and with which chances. */
export function describeCampaignConstruction(
  campaign: CampaignState,
  characterId: CharacterId,
  source: 'inventory' | 'storage',
  rules: CampaignRules,
): CampaignConstructionView {
  const { construction, session } = campaign;
  const { catalog, fieldReach } = rules.construction;
  const owner = ofCharacter(session.ownership.owners, characterId);
  const authority = { playerId: owner, expectedRevision: session.revision };
  const constructionRules = campaignConstructionRules(campaign, rules);

  const option = (
    command: Extract<
      ConstructionCommand,
      { readonly type: 'start-crafting' | 'start-building' | 'start-upgrade' }
    >,
    name: string,
    plan: Parameters<typeof previewConstruction>[2],
  ): CampaignConstructionOption => {
    const category = command.type === 'start-crafting' ? 'crafting' : 'construction';
    const context = campaignConstructionContext(campaign, characterId, category, rules);
    const attempt = executeConstructionCommand(
      construction,
      session,
      command,
      authority,
      constructionRules,
      context,
    );
    return {
      command,
      name,
      obstacle: attempt.ok ? null : attempt,
      approval: command.type === 'start-crafting' ? null : approvalOf(campaign, command, rules),
      ...previewConstruction(session, characterId, plan, constructionRules, context),
    };
  };

  const taken = new Set(
    [...construction.buildings, ...construction.projects.map(({ task }) => task)].flatMap((each) =>
      'place' in each ? [keyOf(each.place)] : [],
    ),
  );
  const near = tilesInRadius(
    knownBoard(session),
    ofCharacter(session.positions, characterId),
    fieldReach,
  );
  const places: readonly BuildingPlace[] = [
    ...[...catalog.sites.keys()].map((siteId) => ({ kind: 'settlement', siteId }) as const),
    ...near.map(({ coordinate }) => ({ kind: 'field', coordinate }) as const),
  ].filter((place) => !taken.has(keyOf(place)));

  return {
    buildings: construction.buildings.flatMap(
      ({ buildingId }) => inspectBuilding(construction, buildingId, catalog) ?? [],
    ),
    projects: construction.projects,
    recipes: [...catalog.recipes.values()].map((recipe) =>
      option(
        { type: 'start-crafting', characterId, recipeId: recipe.id, source },
        recipe.name,
        recipe,
      ),
    ),
    newBuildings: [...catalog.buildings.values()].flatMap((definition) => {
      const { id: definitionId, levels, placement, name } = definition;
      const [plan] = levels;
      if (!plan) return [];
      return places
        .filter((place) => place.kind === placement)
        .map((place) =>
          option({ type: 'start-building', characterId, definitionId, place, source }, name, plan),
        )
        .filter(
          ({ obstacle }) =>
            obstacle?.reason !== 'unsuitable-place' && obstacle?.reason !== 'temple-exists',
        );
    }),
    upgrades: construction.buildings.flatMap(({ buildingId }) => {
      const inspection = inspectBuilding(construction, buildingId, catalog);
      if (!inspection?.nextLevel || inspection.upgrade) return [];
      return [
        option(
          { type: 'start-upgrade', characterId, buildingId, source },
          inspection.definition.name,
          inspection.nextLevel,
        ),
      ];
    }),
  };
}

const keyOf = (place: BuildingPlace): string =>
  place.kind === 'settlement' ? place.siteId : hexKey(place.coordinate);

function approvalOf(
  campaign: CampaignState,
  operation: CampaignProposalOperation,
  rules: CampaignRules,
): CampaignConstructionOption['approval'] {
  const requirement = approvalRequirement(campaign, operation, rules);
  if (!requirement) return null;
  const proposal = findProposal(campaign, operation);
  return {
    requirement,
    proposalId: proposal?.proposalId ?? null,
    isApproved: proposal !== undefined && isProposalApproved(proposal),
  };
}

export interface CampaignProposalView extends CampaignProposal {
  readonly approvals: number;
  readonly approvalsNeeded: number;
  readonly isApproved: boolean;
  readonly isCurrent: boolean;
}

export const describeCampaignProposals = (
  campaign: CampaignState,
  rules: CampaignRules,
): readonly CampaignProposalView[] =>
  campaign.proposals.map((proposal) => ({
    ...proposal,
    approvals: Object.values(proposal.votes).filter((vote) => vote === 'approve').length,
    approvalsNeeded: approvalsNeeded(proposal),
    isApproved: isProposalApproved(proposal),
    isCurrent: isProposalCurrent(campaign, proposal, rules),
  }));

/** Patrons, favor, the temple and every wrath, with the places where each character is now. */
export const describeCampaignDivine = (campaign: CampaignState, rules: CampaignRules): DivineView =>
  describeDivine(campaign.divine, campaign.session, rules.divine, (characterId) =>
    campaignDivinePlaces(campaign, characterId, rules),
  );

export interface CampaignActionView {
  readonly command: CampaignCommand;
  /** Null when it can be done now. */
  readonly refusal: CampaignRefusal | null;
}

const action = (
  campaign: CampaignState,
  command: CampaignCommand,
  playerId: HumanPlayerId,
  rules: CampaignRules,
): CampaignActionView => ({
  command,
  refusal: campaignCommandRefusal(campaign, command, playerId, rules),
});

/**
 * The steps of a turn, with the reason why each cannot be taken. Those that need a choice, such as a
 * destination or an ability, are in the other projections.
 */
export function describeCampaignActions(
  campaign: CampaignState,
  characterId: CharacterId,
  rules: CampaignRules,
): readonly CampaignActionView[] {
  const { session, combat } = campaign;
  const playerId = ofCharacter(session.ownership.owners, characterId);
  const position = ofCharacter(session.positions, characterId);
  const commands: readonly CampaignCommand[] = combat
    ? [
        { system: 'combat', command: { type: 'begin-round' } },
        { system: 'combat', command: { type: 'start-turn', characterId } },
        { system: 'combat', command: { type: 'end-turn', characterId } },
        { system: 'combat', command: { type: 'advance-enemy' } },
      ]
    : [
        { system: 'exploration', command: { type: 'begin-round' } },
        { system: 'exploration', command: { type: 'start-turn', characterId } },
        { system: 'exploration', command: { type: 'end-turn', characterId } },
        ...cachesAt(session, position).map(({ id: cacheId }): CampaignCommand => ({
          system: 'exploration',
          command: { type: 'collect-items', characterId, cacheId, policy: 'partial' },
        })),
      ];
  return commands.map((command) => action(campaign, command, playerId, rules));
}

export interface CampaignRecoveryOption extends CampaignActionView {
  readonly procedure: Pick<
    RecoveryProcedure,
    'id' | 'name' | 'actionPoints' | 'cost' | 'facilityId' | 'check'
  >;
}

/** Every way in which one character could help another, or be helped by a facility, now. */
export function describeCampaignRecovery(
  campaign: CampaignState,
  {
    performerId,
    patientId,
  }: { readonly performerId: CharacterId; readonly patientId: CharacterId },
  rules: CampaignRules,
): readonly CampaignRecoveryOption[] {
  const playerId = ofCharacter(campaign.session.ownership.owners, performerId);
  const treatable = campaign.effects.effects.filter(
    ({ subject, definitionId }) =>
      subject.kind === 'character' &&
      subject.characterId === patientId &&
      rules.effects.effects.get(definitionId)?.treatment !== undefined,
  );
  return [...rules.effects.procedures.values()].flatMap((procedure) => {
    const { id, name, actionPoints, cost, facilityId, check, results } = procedure;
    const isChosen = Object.values(results).some(({ treats }) => treats?.scope === 'chosen');
    const targets = isChosen ? treatable.map(({ effectId }) => ({ effectId })) : [{}];
    return targets.map((target): CampaignRecoveryOption => ({
      procedure: { id, name, actionPoints, cost, facilityId, check },
      ...action(
        campaign,
        {
          system: 'effects',
          command: {
            type: 'perform-recovery',
            procedureId: id,
            performerId,
            patientId,
            ...target,
          },
        },
        playerId,
        rules,
      ),
    }));
  });
}

/** The board that is played on now: what the party knows of the world, or the arena. */
export const campaignBoard = ({ session, combat }: CampaignState) =>
  combat ? combatBoard(combat) : knownBoard(session);
