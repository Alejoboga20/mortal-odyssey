import type { CharacterId } from '../characters/index.js';
import { executeCombatCommand, withdrawFromCombat } from '../combat/index.js';
import { executeConstructionCommand, type ConstructionCommand } from '../construction/index.js';
import { changeFavor, executeDivineCommand } from '../divine/index.js';
import { changeFatigue, executeRecovery, performRecovery } from '../effects/index.js';
import {
  announceEncounter,
  drawEncounter,
  executeEncounterCommand,
  type EncounterCommand,
} from '../encounters/index.js';
import {
  executeSessionCommand,
  passWorldRounds,
  runCommand,
  type CommandAuthority,
  type SessionCommand,
} from '../session/index.js';
import { checkControl, succeed } from '../session/transitions.js';
import {
  campaignConstructionContext,
  campaignConstructionRules,
  campaignDivinePlaces,
  campaignEffectsOn,
  campaignEncounterContext,
  campaignRecoveryAccess,
  costCategoryOf,
} from './contexts.js';
import {
  approvalRequirement,
  checkedOperation,
  findProposal,
  isProposalApproved,
  isProposalCurrent,
  proposalTerms,
} from './proposals.js';
import { CampaignTransaction } from './transaction.js';
import type {
  CampaignCommand,
  CampaignDirective,
  CampaignOwnRefusalReason,
  CampaignProposal,
  CampaignProposalCommand,
  CampaignProposalOperation,
  CampaignRecoveryCommand,
  CampaignRefusal,
  CampaignRules,
  CampaignState,
  CampaignTransition,
} from './types.js';

const refuse = (reason: CampaignOwnRefusalReason): CampaignRefusal => ({ ok: false, reason });

/**
 * Carries out a command of a player with everything that follows from it in any system, or refuses it
 * and changes nothing: no state, no points, no items and no random numbers. A command that succeeds
 * raises the revision of the session by one, however many systems react.
 *
 * @throws RangeError when the command or the content is malformed. Nothing changes then either.
 */
export function executeCampaignCommand(
  campaign: CampaignState,
  command: CampaignCommand,
  authority: CommandAuthority,
  rules: CampaignRules,
): CampaignTransition {
  // Before anything about the command. The owner of the command checks it again, and counts it.
  const issued = runCommand(campaign.session, authority, (session) => succeed(session));
  if (!issued.ok) return issued;
  const transaction = new CampaignTransaction(campaign, rules);
  const refusal = route(transaction, command, authority);
  if (refusal) return refusal;
  return counted(campaign, transaction.finish());
}

/**
 * Why a command would be refused now, or null. For interfaces: it asks the same rules as the command
 * and forgets the result, so it uses no random numbers and reveals none.
 *
 * @throws RangeError when the command is malformed.
 */
export function campaignCommandRefusal(
  campaign: CampaignState,
  command: CampaignCommand,
  playerId: string,
  rules: CampaignRules,
): CampaignRefusal | null {
  const authority = { playerId, expectedRevision: campaign.session.revision };
  const result = executeCampaignCommand(campaign, command, authority, rules);
  return result.ok ? null : result;
}

/**
 * Carries out a decision of the host, as completely as a command. It raises the revision too, because
 * what players decided before was about another situation.
 *
 * @throws RangeError when the directive is malformed.
 */
export function executeCampaignDirective(
  campaign: CampaignState,
  directive: CampaignDirective,
  rules: CampaignRules,
): CampaignTransition {
  const { session } = campaign;
  const transaction = new CampaignTransaction(
    { ...campaign, session: { ...session, revision: session.revision + 1 } },
    rules,
  );
  const refusal = follow(transaction, directive);
  return refusal ?? counted(campaign, transaction.finish());
}

/** Two increments, or none, would be a mistake of the coordinator and break stale commands. */
function counted(before: CampaignState, result: CampaignTransition): CampaignTransition {
  if (result.ok && result.campaign.session.revision !== before.session.revision + 1) {
    throw new Error(
      `Revision ${before.session.revision} became ${result.campaign.session.revision}`,
    );
  }
  return result;
}

function route(
  transaction: CampaignTransaction,
  { system, command }: CampaignCommand,
  authority: CommandAuthority,
): CampaignRefusal | null {
  switch (system) {
    case 'exploration':
      return explore(transaction, command, authority);
    case 'combat': {
      const { session, combat } = transaction.campaign;
      if (!combat) return refuse('not-in-combat');
      const { combatContext } = transaction;
      const result = executeCombatCommand(session, combat, command, authority, combatContext);
      if (!result.ok) return result;
      transaction.keepCombat(result);
      return null;
    }
    case 'construction':
      return construct(transaction, command, authority);
    case 'encounters':
      return encounter(transaction, command, authority);
    case 'effects':
      return recover(transaction, command, authority);
    case 'divine': {
      const { campaign, rules } = transaction;
      const { characterId } = command;
      const refusal = abilityRefusal(transaction, authority, characterId, 'act');
      if (refusal) return refusal;
      const result = executeDivineCommand(campaign.divine, campaign.session, command, {
        authority,
        rules: transaction.sessionRules,
        catalog: rules.divine,
        places: campaignDivinePlaces(campaign, characterId, rules),
      });
      if (!result.ok) return result;
      transaction.keep('divine', result);
      return null;
    }
    case 'campaign':
      return decide(transaction, command, authority);
    default:
      // The types rule this out, but a command can come from JSON.
      throw new RangeError(`Unknown system ${JSON.stringify(system satisfies never)}`);
  }
}

/** Conditions and restrictions belong to the effects system, and most systems do not know them. */
function abilityRefusal(
  { campaign, rules }: CampaignTransaction,
  { playerId }: CommandAuthority,
  characterId: CharacterId,
  what: 'act' | 'move',
): CampaignRefusal | null {
  const refusal = checkControl(campaign.session, playerId, characterId);
  if (refusal) return refusal;
  const { canAct, canMove } = campaignEffectsOn(
    campaign,
    rules,
  )({
    kind: 'character',
    characterId,
  });
  if (what === 'move') return canMove ? null : refuse('character-cannot-move');
  return canAct ? null : refuse('character-cannot-act');
}

function explore(
  transaction: CampaignTransaction,
  command: SessionCommand,
  authority: CommandAuthority,
): CampaignRefusal | null {
  // Whoever cannot act still has a turn, so that time passes for them too.
  const isAboutTurns = command.type === 'start-turn' || command.type === 'end-turn';
  if ('characterId' in command && !isAboutTurns) {
    const what = command.type === 'move-character' ? 'move' : 'act';
    const refusal = abilityRefusal(transaction, authority, command.characterId, what);
    if (refusal) return refusal;
  }
  const { session } = transaction.campaign;
  const result = executeSessionCommand(session, command, authority, transaction.sessionRules);
  if (!result.ok) return result;
  transaction.keepSession(result);
  return null;
}

function construct(
  transaction: CampaignTransaction,
  command: ConstructionCommand,
  authority: CommandAuthority,
): CampaignRefusal | null {
  const { campaign, rules } = transaction;
  const { characterId } = command;
  const refusal = abilityRefusal(transaction, authority, characterId, 'act');
  if (refusal) return refusal;

  let used: CampaignProposal | undefined;
  if (isProposable(command) && approvalRequirement(campaign, command, rules)) {
    used = findProposal(campaign, command);
    if (!used || !isProposalCurrent(campaign, used, rules)) return refuse('approval-required');
    if (!isProposalApproved(used)) return refuse('approval-pending');
  }
  const result = executeConstructionCommand(
    campaign.construction,
    campaign.session,
    command,
    authority,
    campaignConstructionRules(campaign, rules),
    campaignConstructionContext(
      campaign,
      characterId,
      costCategoryOf(campaign, command),
      rules,
      command.type === 'demolish-building' ? command.buildingId : null,
    ),
  );
  if (!result.ok) return result;
  // An approval is for one time.
  if (used) {
    const { proposalId } = used;
    transaction.keepOwn(
      { proposals: campaign.proposals.filter((each) => each !== used) },
      { type: 'proposal-ended', proposalId, reason: 'carried-out' },
    );
  }
  transaction.keep('construction', result);
  return null;
}

const isProposable = (command: ConstructionCommand): command is CampaignProposalOperation =>
  command.type === 'start-building' ||
  command.type === 'start-upgrade' ||
  command.type === 'demolish-building';

function encounter(
  transaction: CampaignTransaction,
  command: EncounterCommand,
  authority: CommandAuthority,
): CampaignRefusal | null {
  const { campaign, rules } = transaction;
  const { characterId } = command;
  // For choices, encounters say which of the participants cannot act.
  const refusal =
    command.type === 'choose-in-encounter'
      ? null
      : abilityRefusal(transaction, authority, characterId, 'act');
  if (refusal) return refusal;
  const result = executeEncounterCommand(
    campaign.encounters,
    campaign.session,
    command,
    authority,
    campaignEncounterContext(campaign, rules, characterId),
  );
  if (!result.ok) return result;
  transaction.keep('encounters', result);
  return null;
}

function recover(
  transaction: CampaignTransaction,
  { procedureId, performerId, patientId, effectId }: CampaignRecoveryCommand,
  authority: CommandAuthority,
): CampaignRefusal | null {
  const { campaign, rules, sessionRules } = transaction;
  const { session, effects } = campaign;
  if (session.turns.context !== 'exploration') return refuse('combat-in-progress');
  const recovery = {
    recoveryId: transaction.nextRecoveryId(),
    procedureId,
    performerId,
    patientId,
    ...(effectId !== undefined && { effectId }),
  };
  const refusal = checkControl(session, authority.playerId, performerId);
  if (refusal) return refusal;
  const access = campaignRecoveryAccess(campaign, recovery, rules);
  const { condition } = campaignEffectsOn(
    campaign,
    rules,
  )({ kind: 'character', characterId: performerId });
  const isCaredFor =
    condition !== 'able' && rules.effects.procedures.get(procedureId)?.performer === 'facility';
  // Whoever is not able has no turn to pay from, and a facility does not need one.
  const result = isCaredFor
    ? runCommand(session, authority, (current) =>
        performRecovery(effects, current, recovery, access, rules.effects, sessionRules),
      )
    : executeRecovery(effects, session, recovery, authority, access, rules.effects, sessionRules);
  if (!result.ok) return result;
  transaction.keep('effects', result);
  return null;
}

/** Decisions of people. No character has to do anything for them, so no turn is needed. */
function decide(
  transaction: CampaignTransaction,
  command: CampaignProposalCommand,
  authority: CommandAuthority,
): CampaignRefusal | null {
  const { playerId } = authority;
  const count = () => {
    const result = runCommand(transaction.campaign.session, authority, (session) =>
      succeed(session),
    );
    if (result.ok) transaction.keepSession(result);
  };
  if (command.type === 'propose-construction') {
    const proposal = newProposal(transaction, command.operation, playerId);
    if ('ok' in proposal) return proposal;
    count();
    const { proposals, proposalCount } = transaction.campaign;
    transaction.keepOwn(
      { proposals: [...proposals, proposal], proposalCount: proposalCount + 1 },
      { type: 'proposal-made', proposal },
    );
    return null;
  }

  const { proposals } = transaction.campaign;
  const { proposalId } = command;
  const proposal = proposals.find((each) => each.proposalId === proposalId);
  if (!proposal) return refuse('unknown-proposal');
  switch (command.type) {
    case 'withdraw-proposal':
      if (proposal.proposedBy !== playerId) return refuse('not-the-proposer');
      count();
      transaction.keepOwn(
        { proposals: proposals.filter((each) => each !== proposal) },
        { type: 'proposal-ended', proposalId, reason: 'withdrawn' },
      );
      return null;
    case 'vote-on-proposal': {
      const { vote } = command;
      if ((vote as string) !== 'approve' && (vote as string) !== 'reject') {
        throw new RangeError(`Unknown vote ${JSON.stringify(vote)}`);
      }
      if (!proposal.voterIds.includes(playerId)) return refuse('not-a-voter');
      if (Object.hasOwn(proposal.votes, playerId) && proposal.votes[playerId] === vote) {
        return refuse('already-voted');
      }
      const voted = { ...proposal, votes: { ...proposal.votes, [playerId]: vote } };
      count();
      transaction.keepOwn(
        { proposals: proposals.map((each) => (each === proposal ? voted : each)) },
        {
          type: 'proposal-voted',
          proposalId,
          playerId,
          vote,
          isApproved: isProposalApproved(voted),
        },
      );
      return null;
    }
    default:
      throw new RangeError(`Unknown command ${JSON.stringify(command satisfies never)}`);
  }
}

function newProposal(
  { campaign, rules }: CampaignTransaction,
  wanted: CampaignProposalOperation,
  playerId: string,
): CampaignProposal | CampaignRefusal {
  const operation = checkedOperation(wanted);
  const refusal = checkControl(campaign.session, playerId, operation.characterId);
  if (refusal) return refusal;
  const terms = proposalTerms(campaign, operation, rules);
  if (!terms) return refuse('proposal-not-possible');
  const requirement = approvalRequirement(campaign, operation, rules);
  if (!requirement) return refuse('approval-not-needed');
  if (findProposal(campaign, operation)) return refuse('already-proposed');
  return {
    proposalId: `proposal-${campaign.proposalCount + 1}`,
    proposedBy: playerId,
    operation,
    requirement,
    ...terms,
    voterIds: campaign.session.ownership.playerIds,
    votes: { [playerId]: 'approve' },
  };
}

function follow(
  transaction: CampaignTransaction,
  directive: CampaignDirective,
): CampaignRefusal | null {
  const { campaign, rules } = transaction;
  const { session, encounters, combat } = campaign;
  switch (directive.type) {
    case 'carry-out':
      transaction.take([directive.request], []);
      return null;
    case 'announce-encounter':
    case 'draw-encounter': {
      const context = campaignEncounterContext(campaign, rules);
      const result =
        directive.type === 'announce-encounter'
          ? announceEncounter(encounters, session, directive.encounterId, context)
          : drawEncounter(encounters, session, directive, context);
      if (!result.ok) return result;
      transaction.keep('encounters', result);
      return null;
    }
    case 'change-favor':
      transaction.keep('divine', changeFavor(campaign.divine, session, directive, rules.divine));
      return null;
    case 'change-fatigue':
      transaction.keep(
        'effects',
        changeFatigue(campaign.effects, session, directive, rules.effects),
      );
      return null;
    case 'pass-world-rounds': {
      const result = passWorldRounds(session, directive.rounds, directive.reason);
      if (!result.ok) return result;
      transaction.keepSession(result);
      return null;
    }
    case 'withdraw-from-combat': {
      if (!combat) return refuse('not-in-combat');
      const result = withdrawFromCombat(session, combat, transaction.combatContext);
      if (!result.ok) return result;
      transaction.keepCombat(result);
      return null;
    }
    default:
      throw new RangeError(`Unknown directive ${JSON.stringify(directive satisfies never)}`);
  }
}
