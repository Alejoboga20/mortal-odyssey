import {
  getPartyCharacter,
  type GameSession,
  type InventoryFailure,
  type InventoryFailureReason,
  type ItemEntry,
  type MovementPlan,
} from '@mortal-odyssey/game-core';

import type { Problem } from '../board-sandbox-store.ts';
import type { DiagnosticEvent, DiagnosticRefusal } from '../diagnostic-game.ts';
import { itemName } from '../gameplay-fixtures.ts';
import type { turnStep } from '../turn-step.ts';
import { describe, NONE } from './format.ts';

/** English words for the plain data of the session. Only for this sandbox. */

const STEPS = { 'begin-round': 'Begin round', 'start-turn': 'Start turn', 'end-turn': 'End turn' };
export const stepLabel = (step: ReturnType<typeof turnStep>['step']): string => STEPS[step];

export const signed = (value: number): string => (value < 0 ? String(value) : `+${value}`);

export const itemText = (entry: ItemEntry): string =>
  entry.kind === 'stack' ? `${entry.quantity} ${itemName(entry.itemId)}` : itemName(entry.itemId);

export const itemsText = (items: readonly ItemEntry[]): string =>
  items.length > 0 ? items.map(itemText).join(', ') : 'nothing';

const PLAN_PROBLEMS: Readonly<Record<Extract<MovementPlan, { found: false }>['reason'], string>> = {
  'already-there': 'already there',
  'tile-not-discovered': 'not discovered yet',
  'tile-not-on-board': 'no such tile',
  'no-known-way': 'no known way there',
};

export function planText(plan: MovementPlan | null, remaining: number): string {
  if (!plan) return NONE;
  if (!plan.found) return PLAN_PROBLEMS[plan.reason];
  return plan.cost <= remaining ? 'within the points' : 'not enough movement points';
}

const ITEM_PROBLEMS: Readonly<Record<InventoryFailureReason, string>> = {
  'slots-full': 'no free slot',
  'carry-limit': 'too much to carry',
  'insufficient-items': 'not enough items',
  'insufficient-funds': 'not enough Drachmas',
  'slot-empty': 'nothing there',
  'stack-full': 'the stack is full',
  'incompatible-stacks': 'these do not stack',
  'wrong-equipment-slot': 'it does not go there',
  'requirement-not-met': 'a requirement is not met',
  'not-storable': 'it cannot be stored',
  unauthorized: 'not on the right tile',
};

const failureText = ({ reason, itemId, quantity }: InventoryFailure): string =>
  [
    ITEM_PROBLEMS[reason],
    itemId === undefined ? '' : `: ${itemName(itemId)}`,
    quantity === undefined ? '' : ` (${quantity})`,
  ].join('');

function refusalText(refusal: DiagnosticRefusal): string {
  switch (refusal.reason) {
    case 'insufficient-points': {
      const { movement, action } = refusal.missing;
      return `not enough points: ${movement} movement and ${action} action missing`;
    }
    case 'inventory':
      return refusal.failures.map(failureText).join('; ');
    default:
      return refusal.reason.replaceAll('-', ' ');
  }
}

export function problemText(problem: Problem, { revision }: GameSession): string {
  if (problem.kind === 'error') return problem.message;
  return `Refused: ${refusalText(problem.refusal)}. Nothing changed (revision ${revision}).`;
}

/** Null for events that others already explain. */
export function eventText(event: DiagnosticEvent, { party }: GameSession): string | null {
  const name = (id: string) => getPartyCharacter(party, id).name;
  switch (event.type) {
    case 'round-started':
      return `Round ${event.round} begins`;
    case 'round-completed':
      return `Round ${event.round} is complete`;
    case 'turn-started': {
      const { movement, action, participantId } = event;
      const dice = movement.roll ? ` (rolled ${movement.roll.rolls.join(', ')})` : '';
      return `${name(participantId)} starts: ${movement.points} movement${dice}, ${action.points} action`;
    }
    case 'turn-ended':
      return `${name(event.participantId)} ends the turn`;
    case 'movement-points-spent':
      return null;
    case 'action-points-spent':
      return `${name(event.participantId)} spends ${event.amount} action, ${event.remaining} left`;
    case 'character-moved':
      return `${name(event.characterId)} moves to ${describe(event.path.at(-1) ?? null)} for ${event.cost}`;
    case 'tiles-discovered':
      return `${event.coordinates.length} tiles discovered`;
    case 'traversal-changed':
      return `The way at ${event.change.coordinates.map(describe).join('; ')} changes`;
    case 'traversal-change-ended':
      return `The change at ${event.change.coordinates.map(describe).join('; ')} ends`;
    case 'items-collected': {
      const left = event.remaining.length > 0 ? `, ${itemsText(event.remaining)} left` : '';
      return `${name(event.characterId)} collects ${itemsText(event.accepted)}${left}`;
    }
    case 'items-given':
      return `${name(event.characterId)} gives ${itemsText(event.moved)} to ${name(event.toCharacterId)}`;
    case 'drachmas-given':
      return `${name(event.characterId)} gives ${event.amount} Drachmas to ${name(event.toCharacterId)}`;
    case 'items-deposited':
      return `${name(event.characterId)} deposits ${itemsText(event.moved)}`;
    case 'items-withdrawn':
      return `${name(event.characterId)} withdraws ${itemsText(event.moved)}`;
    case 'item-equipped':
    case 'item-unequipped':
      return `${name(event.characterId)}: ${event.instanceId} ${
        event.type === 'item-equipped' ? 'equipped' : 'unequipped'
      } (${event.equipmentSlot})`;
    case 'cost-paid':
      return event.items.length > 0
        ? `${name(event.characterId)} uses ${itemsText(event.items)}`
        : null;
    case 'reward-delivered': {
      const { accepted, remaining, drachmas } = event;
      const left = remaining.length > 0 ? `; ${itemsText(remaining)} stay on the tile` : '';
      return `${name(event.characterId)} gets ${itemsText(accepted)} and ${drachmas} Drachmas${left}`;
    }
    case 'health-changed':
      return `${name(event.characterId)}: health ${event.from} to ${event.to}`;
    case 'check-resolved': {
      const { naturalRoll, modifiers, total, difficulty, outcome } = event.result;
      return `${name(event.characterId)} rolls ${naturalRoll} ${signed(modifiers.total)} = ${total} against ${difficulty}: ${outcome}`;
    }
    case 'interaction-resolved':
      return event.text;
    case 'ownership-changed':
      return 'Characters change hands';
    case 'debug-changed':
      return `Debug: ${event.what} changed`;
    default:
      return event.type;
  }
}
