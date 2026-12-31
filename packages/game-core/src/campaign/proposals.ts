import type { CharacterId } from '../characters/index.js';
import {
  previewConstruction,
  type ConstructionCost,
  type ConstructionPlan,
} from '../construction/index.js';
import {
  checkedPlace,
  occupiedPlaces,
  placeKey,
  suitsPlace,
  upgradeOf,
} from '../construction/state.js';
import { campaignConstructionContext, campaignConstructionRules } from './contexts.js';
import type {
  ApprovalRequirement,
  CampaignProposal,
  CampaignProposalOperation,
  CampaignRules,
  CampaignState,
} from './types.js';

/*
 * Who has to agree to what: section 04 of the Game Design Document. Votes belong to people, so
 * nothing here counts characters.
 */

/**
 * What an operation needs, whatever pays for it. Null for one that nobody has to approve, and for
 * one that names something unknown: the construction system refuses that.
 */
export function approvalRequirement(
  { construction }: CampaignState,
  operation: CampaignProposalOperation,
  { construction: { catalog }, policies: { approvals } }: CampaignRules,
): ApprovalRequirement | null {
  const orNull = (rule: ApprovalRequirement | 'none') => (rule === 'none' ? null : rule);
  switch (operation.type) {
    case 'start-building': {
      const definition = catalog.buildings.get(operation.definitionId);
      if (!definition) return null;
      return definition.placement === 'settlement' ? 'majority' : orNull(approvals.fieldStructures);
    }
    case 'start-upgrade':
      return orNull(approvals.upgrades);
    case 'demolish-building': {
      const building = construction.buildings.find(
        ({ buildingId }) => buildingId === operation.buildingId,
      );
      if (!building) return null;
      const isTemple = catalog.buildings.get(building.definitionId)?.category === 'temple';
      return isTemple ? 'unanimity' : orNull(approvals.otherDemolitions);
    }
  }
}

/** How many of the voters have to approve. */
export const approvalsNeeded = ({
  requirement,
  voterIds,
}: Pick<CampaignProposal, 'requirement' | 'voterIds'>): number =>
  requirement === 'unanimity' ? voterIds.length : Math.floor(voterIds.length / 2) + 1;

export const isProposalApproved = (proposal: CampaignProposal): boolean =>
  Object.values(proposal.votes).filter((vote) => vote === 'approve').length >=
  approvalsNeeded(proposal);

/** Internal. A copy with nothing but what an operation has, because it comes from players and saves. */
export function checkedOperation(operation: CampaignProposalOperation): CampaignProposalOperation {
  const { type, characterId } = operation;
  switch (type) {
    case 'start-building': {
      const { definitionId, place, source } = operation;
      return { type, characterId, definitionId, place: checkedPlace(place), source };
    }
    case 'start-upgrade':
      return { type, characterId, buildingId: operation.buildingId, source: operation.source };
    case 'demolish-building':
      return { type, characterId, buildingId: operation.buildingId };
    default:
      // The types rule this out, but a command can come from JSON.
      throw new RangeError(`Unknown operation ${JSON.stringify(operation satisfies never)}`);
  }
}

/** Internal. */
export function findProposal(
  { proposals }: CampaignState,
  operation: CampaignProposalOperation,
): CampaignProposal | undefined {
  const key = operationKey(operation);
  return proposals.find((each) => operationKey(each.operation) === key);
}

/** The order of the keys is that of `checkedOperation`. */
const operationKey = (operation: CampaignProposalOperation): string =>
  JSON.stringify(checkedOperation(operation));

/** Internal. What voters are told, or null when the operation is not possible at all now. */
export function proposalTerms(
  campaign: CampaignState,
  operation: CampaignProposalOperation,
  rules: CampaignRules,
): Pick<CampaignProposal, 'cost' | 'buildingLevel'> | null {
  const { construction, session } = campaign;
  const { catalog } = rules.construction;
  const { characterId } = operation;
  if (operation.type === 'start-building') {
    const definition = catalog.buildings.get(operation.definitionId);
    const [plan] = definition?.levels ?? [];
    if (!definition || !plan) return null;
    const { place } = operation;
    const occupied = occupiedPlaces(construction);
    const isTemple = (id: string) => catalog.buildings.get(id)?.category === 'temple';
    const isPossible =
      suitsPlace(definition, place, session, catalog) &&
      !occupied.some((each) => placeKey(each.place) === placeKey(place)) &&
      !(isTemple(definition.id) && occupied.some((each) => isTemple(each.definitionId)));
    if (!isPossible) return null;
    return { cost: costOf(campaign, characterId, plan, rules), buildingLevel: null };
  }

  const { buildingId } = operation;
  const building = construction.buildings.find((each) => each.buildingId === buildingId);
  if (!building || upgradeOf(construction, buildingId)) return null;
  const definition = catalog.buildings.get(building.definitionId);
  const { level: buildingLevel } = building;
  if (operation.type === 'demolish-building') {
    return definition?.demolition ? { cost: { materials: [], drachmas: 0 }, buildingLevel } : null;
  }
  const plan = definition?.levels[buildingLevel];
  return plan ? { cost: costOf(campaign, characterId, plan, rules), buildingLevel } : null;
}

const costOf = (
  campaign: CampaignState,
  characterId: CharacterId,
  plan: ConstructionPlan,
  rules: CampaignRules,
): Required<ConstructionCost> => {
  const { materials, drachmas = 0 } = previewConstruction(
    campaign.session,
    characterId,
    plan,
    campaignConstructionRules(campaign, rules),
    campaignConstructionContext(campaign, characterId, 'construction', rules),
  ).cost;
  return { materials, drachmas };
};

/**
 * Whether a proposal still is about what its voters were told: the same people, the same cost, and
 * something that is still possible. One that is not must never be carried out.
 */
export function isProposalCurrent(
  campaign: CampaignState,
  proposal: CampaignProposal,
  rules: CampaignRules,
): boolean {
  const { playerIds } = campaign.session.ownership;
  const { voterIds, operation, cost, buildingLevel, requirement } = proposal;
  const isSameElectorate =
    voterIds.length === playerIds.length && voterIds.every((id) => playerIds.includes(id));
  if (!isSameElectorate) return false;
  if (approvalRequirement(campaign, operation, rules) !== requirement) return false;
  const terms = proposalTerms(campaign, operation, rules);
  return JSON.stringify(terms) === JSON.stringify({ cost, buildingLevel });
}
