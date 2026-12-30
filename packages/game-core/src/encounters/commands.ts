import type { CharacterId } from '../characters/index.js';
import {
  payForAction,
  runCommand,
  type CommandAuthority,
  type GameSession,
  type SessionTransition,
} from '../session/index.js';
import { getEncounterDefinition } from './catalog.js';
import { currentStage, findKnownEncounter, makeChoice, tryChoice } from './choices.js';
import { EncounterProgress } from './progress.js';
import type {
  EncounterCommand,
  EncounterContext,
  EncounterRefusal,
  EncounterState,
  EncounterTransition,
} from './types.js';

type SimpleReason = Extract<
  EncounterRefusal['reason'],
  | 'unknown-encounter'
  | 'unknown-choice'
  | 'unknown-quest'
  | 'quest-not-available'
  | 'reward-not-due'
  | 'encounter-already-known'
  | 'no-encounter-left'
>;

/** Internal. */
export const refuseEncounter = (reason: SimpleReason): EncounterRefusal => ({ ok: false, reason });

/**
 * Carries out a command of a player completely, or refuses it and changes nothing: no state, no
 * points, no items and no random numbers. The requests in the result were not carried out.
 *
 * @throws RangeError when the command is malformed. Nothing changes then either.
 */
export const executeEncounterCommand = (
  state: EncounterState,
  session: GameSession,
  command: EncounterCommand,
  authority: CommandAuthority,
  context: EncounterContext,
): EncounterTransition =>
  runCommand<EncounterTransition>(session, authority, (current) => {
    const { playerId } = authority;
    switch (command.type) {
      case 'choose-in-encounter':
        return choose(state, current, command, playerId, context);
      case 'accept-quest':
        return acceptQuest(state, current, command, playerId, context);
      case 'claim-quest-reward':
        return claimReward(state, current, command, playerId, context);
      default:
        // The types rule this out, but a command can come from JSON.
        throw new RangeError(`Unknown command ${JSON.stringify(command satisfies never)}`);
    }
  });

function choose(
  state: EncounterState,
  session: GameSession,
  command: Extract<EncounterCommand, { readonly type: 'choose-in-encounter' }>,
  playerId: string,
  context: EncounterContext,
): EncounterTransition {
  const instance = findKnownEncounter(state, command.encounterId);
  if (!instance) return refuseEncounter('unknown-encounter');
  const definition = getEncounterDefinition(context.catalog, instance.definitionId);
  const choice = currentStage(definition, instance).choices.find(
    ({ id }) => id === command.choiceId,
  );
  if (!choice) return refuseEncounter('unknown-choice');

  const participation = command;
  const attempt = { state, session, context, instance, choice, participation, playerId };
  const { obstacles, paid } = tryChoice(attempt);
  const [first] = obstacles;
  if (first?.kind === 'session') return first.refusal;
  if (first) return { ok: false, reason: 'choice-unavailable', obstacles };

  const progress = new EncounterProgress(state, session, context);
  progress.keep(paid);
  makeChoice(progress, { ...attempt, session: paid.session });
  progress.run();
  return progress.result();
}

function acceptQuest(
  state: EncounterState,
  session: GameSession,
  { questId, characterId }: { readonly questId: string; readonly characterId: CharacterId },
  playerId: string,
  context: EncounterContext,
): EncounterTransition {
  const { acceptQuest: action } = context.actionCosts;
  const paid = payForAction(session, { playerId, characterId, cost: { action } });
  if (!paid.ok) return paid;
  const quest = state.quests.find((each) => each.questId === questId);
  if (!quest) return refuseEncounter('unknown-quest');
  if (quest.status !== 'available') return refuseEncounter('quest-not-available');
  return complete(state, paid, context, (progress) => {
    progress.activateQuest(questId, [characterId]);
  });
}

function claimReward(
  state: EncounterState,
  session: GameSession,
  command: Extract<EncounterCommand, { readonly type: 'claim-quest-reward' }>,
  playerId: string,
  context: EncounterContext,
): EncounterTransition {
  const { questId, rewardId, characterId } = command;
  const { claimReward: action } = context.actionCosts;
  const paid = payForAction(session, { playerId, characterId, cost: { action } });
  if (!paid.ok) return paid;
  const quest = state.quests.find((each) => each.questId === questId);
  if (!quest) return refuseEncounter('unknown-quest');
  const reward = quest.rewards.find((each) => each.rewardId === rewardId);
  if (!reward || reward.delivery) return refuseEncounter('reward-not-due');
  return complete(state, paid, context, (progress) => {
    progress.deliverQuestReward(questId, rewardId, characterId);
  });
}

function complete(
  state: EncounterState,
  paid: Extract<SessionTransition, { readonly ok: true }>,
  context: EncounterContext,
  change: (progress: EncounterProgress) => void,
): EncounterTransition {
  const progress = new EncounterProgress(state, paid.session, context);
  // Only what follows from the session: its state is already the one after paying.
  progress.keep(paid);
  change(progress);
  progress.run();
  return progress.result();
}
