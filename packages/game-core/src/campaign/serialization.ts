import { isRecord } from '../board/board.js';
import {
  deserializeCombat,
  serializeCombat,
  type CombatState,
  type CombatStateData,
} from '../combat/index.js';
import {
  deserializeConstructionState,
  serializeConstructionState,
  type ConstructionStateData,
} from '../construction/index.js';
import {
  deserializeDivineState,
  serializeDivineState,
  type DivineStateData,
} from '../divine/index.js';
import {
  deserializeEffectsState,
  serializeEffectsState,
  type EffectsStateData,
} from '../effects/index.js';
import {
  deserializeEncounters,
  serializeEncounters,
  type EncounterStateData,
} from '../encounters/index.js';
import {
  deserializeSession,
  serializeSession,
  worldClock,
  type GameSessionData,
} from '../session/index.js';
import { campaignConstructionRules } from './contexts.js';
import { checkCampaignRules } from './create.js';
import { checkedOperation, isProposalCurrent } from './proposals.js';
import { CampaignTransaction } from './transaction.js';
import type { CampaignProposal, CampaignRules, CampaignState, ProposalVote } from './types.js';

export const CAMPAIGN_DATA_VERSION = 1;

/**
 * The JSON-compatible form of a campaign. Each part has the version of its own system. Rules and
 * content are not in it: whoever saves has to remember which ones the campaign used.
 */
export interface CampaignStateData extends Pick<CampaignState, 'proposals' | 'proposalCount'> {
  readonly version: typeof CAMPAIGN_DATA_VERSION;
  readonly session: GameSessionData;
  readonly combat: CombatStateData | null;
  readonly construction: ConstructionStateData;
  readonly encounters: EncounterStateData;
  readonly effects: EffectsStateData;
  readonly divine: DivineStateData;
}

export const serializeCampaign = (campaign: CampaignState): CampaignStateData => ({
  version: CAMPAIGN_DATA_VERSION,
  session: serializeSession(campaign.session),
  combat: campaign.combat && serializeCombat(campaign.combat),
  construction: serializeConstructionState(campaign.construction),
  encounters: serializeEncounters(campaign.encounters),
  effects: serializeEffectsState(campaign.effects),
  divine: serializeDivineState(campaign.divine),
  proposals: campaign.proposals,
  proposalCount: campaign.proposalCount,
});

/**
 * Restores a campaign from parsed JSON, which is not trusted. Every system checks its own part, and
 * this checks that they belong together. It rolls, applies and publishes nothing: a campaign with
 * anything left to do is not one that was saved here, and is rejected.
 *
 * @throws RangeError or TypeError when the data is not a consistent campaign of a supported version.
 */
export function deserializeCampaign(data: unknown, rules: CampaignRules): CampaignState {
  checkCampaignRules(rules);
  const saved = record('state', data);
  if (saved.version !== CAMPAIGN_DATA_VERSION) {
    throw new RangeError(`Unsupported campaign data version ${JSON.stringify(saved.version)}`);
  }
  // The modifiers of effects and gods are not known yet. They change no data.
  const session = deserializeSession(saved.session, rules.session);
  const proposalCount = count('number of proposals', saved.proposalCount);
  const base = {
    session,
    combat:
      saved.combat === null ? null : deserializeCombat(saved.combat, session, rules.combat.catalog),
    construction: deserializeConstructionState(saved.construction, session, {
      ...rules.construction,
      session: rules.session,
    }),
    encounters: deserializeEncounters(saved.encounters, session, {
      catalog: rules.encounters.catalog,
      rules: rules.session,
    }),
    effects: deserializeEffectsState(saved.effects, session, rules.effects),
    divine: deserializeDivineState(saved.divine, session, rules.divine),
    proposalCount,
  };
  const campaign: CampaignState = {
    ...base,
    proposals: list('proposals', saved.proposals).map((each) => proposal(each, proposalCount)),
  };
  // Throws when a modifier does not fit the characters.
  campaignConstructionRules(campaign, rules);
  checkCombat(campaign);
  checkEffects(campaign);
  checkTemple(campaign, rules);
  checkStructures(campaign, rules);
  checkMilestones(campaign, rules);
  checkProposals(campaign, rules);
  checkNothingLeft(campaign, rules);
  return campaign;
}

/** Exploration waits exactly while a combat goes on, and an encounter waits for exactly that one. */
function checkCombat({ session, combat, encounters }: CampaignState): void {
  const { turns } = session;
  const suspendedFor = turns.context === 'suspended-exploration' ? turns.reason : null;
  if (suspendedFor !== (combat?.combatId ?? null)) invalid('exploration and combat');
  if (combat?.outcome) invalid('a combat that is over');
  for (const { combat: pending } of encounters.encounters) {
    if (pending && pending.combatId !== combat?.combatId) {
      invalid(`the combat "${pending.combatId}" of an encounter does not exist`);
    }
  }
  if (combat?.cause.system !== 'encounters') return;
  const { id } = combat.cause;
  const isExpected = encounters.encounters.some(
    ({ encounterId, combat: pending }) => encounterId === id && pending !== null,
  );
  if (!isExpected) invalid(`no encounter waits for the combat "${combat.combatId}"`);
}

/** Enemies, clocks and falls of combats only exist in the current one. */
function checkEffects({ session, combat, effects }: CampaignState): void {
  const isCurrent = (combatId: string | null) => combatId === null || isThis(combat, combatId);
  if (effects.world.elapsedRounds > worldClock(session).elapsedRounds) invalid('world clock');
  if (combat && effects.endedCombatIds.includes(combat.combatId)) invalid('combat that has ended');
  for (const [combatId, { elapsedRounds }] of Object.entries(effects.combats)) {
    if (!isThis(combat, combatId)) invalid(`time of the combat "${combatId}"`);
    if (elapsedRounds > combat.turns.clock.elapsedRounds) invalid('combat clock');
  }
  for (const { effectId, subject, combatId } of effects.effects) {
    if (!isCurrent(combatId)) invalid(`the combat of the effect "${effectId}"`);
    if (subject.kind !== 'enemy') continue;
    const isKnown =
      isThis(combat, subject.combatId) &&
      combat.enemies.some(({ participantId }) => participantId === subject.participantId);
    if (!isKnown) invalid(`the subject of the effect "${effectId}"`);
  }
  for (const [characterId, { lost }] of Object.entries(effects.characters)) {
    if (lost && !isCurrent(lost.combatId)) invalid(`the combat in which ${characterId} fell`);
  }
}

const isThis = (combat: CombatState | null, combatId: string): combat is CombatState =>
  combat?.combatId === combatId;

/** The gods and the construction system have to mean the same temple. */
function checkTemple({ construction, divine }: CampaignState, rules: CampaignRules): void {
  const standing = construction.buildings.find(
    ({ definitionId, place }) =>
      place.kind === 'settlement' && rules.divine.temples.has(definitionId),
  );
  const deityId = standing && rules.divine.temples.get(standing.definitionId)?.id;
  if (standing?.buildingId !== divine.temple?.buildingId || deityId !== divine.temple?.deityId) {
    invalid('the temple');
  }
  for (const { buildingId } of divine.wraths) {
    if (construction.buildings.some((each) => each.buildingId === buildingId)) {
      invalid('a wrath about a temple that stands');
    }
  }
}

/** What a structure does to its tile lasts exactly as long as it stands. */
function checkStructures(
  { session, construction }: CampaignState,
  { construction: { catalog } }: CampaignRules,
): void {
  const changed = session.traversalChanges.flatMap(({ cause }) =>
    cause.system === 'construction' ? [cause.id] : [],
  );
  const changing = construction.buildings.flatMap(({ buildingId, definitionId, level, place }) =>
    place.kind === 'field' && catalog.buildings.get(definitionId)?.levels[level - 1]?.traversal
      ? [buildingId]
      : [],
  );
  const isSame = changed.length === changing.length && changing.every((id) => changed.includes(id));
  if (!isSame) invalid('the structures of the board');
}

/** The level comes only from milestones of the main narrative that were reached. */
function checkMilestones(
  { session, encounters }: CampaignState,
  { encounters: { catalog } }: CampaignRules,
): void {
  const reached = encounters.quests.flatMap(({ questId, reachedMilestoneIds }) =>
    catalog.quests.get(questId)?.line === 'main' ? reachedMilestoneIds : [],
  );
  const { milestoneIds } = session.party;
  if (!milestoneIds.every((id) => reached.includes(id))) invalid('a level without its milestone');
}

function checkProposals(campaign: CampaignState, rules: CampaignRules): void {
  const ids = campaign.proposals.map(({ proposalId }) => proposalId);
  const operations = campaign.proposals.map(({ operation }) => JSON.stringify(operation));
  if (new Set(ids).size !== ids.length || new Set(operations).size !== ids.length) {
    invalid('a proposal is repeated');
  }
  // The electorate, the cost and the requirement are calculated again and compared.
  const outdated = campaign.proposals.find((each) => !isProposalCurrent(campaign, each, rules));
  if (outdated) invalid(`"${outdated.proposalId}" is outdated`);
}

/** The most general check: eligibility, health, discoveries and quests are up to date. */
function checkNothingLeft(campaign: CampaignState, rules: CampaignRules): void {
  const transaction = new CampaignTransaction(campaign, rules);
  transaction.updateEncounters();
  const result = transaction.finish();
  if (!result.ok) return invalid(result.reason);
  const [event] = result.events;
  if (event || result.requests.length > 0)
    invalid(`${event?.type ?? 'a request'} is still to come`);
}

function proposal(data: unknown, proposalCount: number): CampaignProposal {
  const saved = record('proposal', data);
  const { proposalId, proposedBy, requirement, buildingLevel } = saved;
  const number = typeof proposalId === 'string' ? /^proposal-([1-9]\d*)$/.exec(proposalId) : null;
  if (typeof proposalId !== 'string' || !number || Number(number[1]) > proposalCount) {
    return invalid('identifier of a proposal');
  }
  if (requirement !== 'majority' && requirement !== 'unanimity') return invalid('requirement');
  const voterIds = list('voters', saved.voterIds).map((id) => text('voter', id));
  if (new Set(voterIds).size !== voterIds.length) invalid('a voter is repeated');
  const votes = Object.fromEntries(
    Object.entries(record('votes', saved.votes)).map(([id, vote]): [string, ProposalVote] => {
      if (!voterIds.includes(id) || (vote !== 'approve' && vote !== 'reject')) invalid('vote');
      return [id, vote];
    }),
  );
  if (!voterIds.includes(text('proposer', proposedBy))) invalid('proposer');
  const cost = record('cost', saved.cost);
  const operation = record('operation', saved.operation);
  if (operation.type === 'start-building') record('place', operation.place);
  return {
    proposalId,
    proposedBy: text('proposer', proposedBy),
    // Compared with what the campaign would calculate, so wrong values are found there.
    operation: checkedOperation(operation as never),
    requirement,
    cost: {
      materials: list('materials', cost.materials).map((each) => {
        const { itemId, quantity } = record('material', each);
        return { itemId: text('material', itemId), quantity: count('quantity', quantity) };
      }),
      drachmas: count('drachmas', cost.drachmas),
    },
    buildingLevel: buildingLevel === null ? null : count('level', buildingLevel),
    voterIds,
    votes,
  };
}

const record = (name: string, value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : invalid(name);

const list = (name: string, value: unknown): unknown[] =>
  Array.isArray(value) ? Array.from<unknown>(value) : invalid(name);

const text = (name: string, value: unknown): string =>
  typeof value === 'string' && value !== '' ? value : invalid(name);

const count = (name: string, value: unknown): number =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : invalid(name);

function invalid(what: string): never {
  throw new RangeError(`Invalid campaign data: ${what}`);
}

/**
 * Whether two campaigns are the same in everything that is saved, whatever the order of the keys. For
 * tests and diagnostics.
 */
export const isSameCampaign = (a: CampaignState, b: CampaignState): boolean =>
  toSortedJson(serializeCampaign(a)) === toSortedJson(serializeCampaign(b));

const toSortedJson = (data: unknown): string =>
  JSON.stringify(data, (_, value: unknown) =>
    isRecord(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );
