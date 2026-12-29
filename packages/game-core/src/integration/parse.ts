import { isRecord } from '../board/board.js';
import { hexCoordinate, hexKey, type HexCoordinate } from '../board/index.js';
import {
  GAME_SYSTEMS,
  type BuildingPlace,
  type Cause,
  type EffectSubject,
  type IntegrationMessage,
  type RemoveEffectsRequest,
  type TraversalEffect,
} from './types.js';

type Data = Record<string, unknown>;

/**
 * A checked copy of a request or an event, without unknown fields. For parsed JSON, content and
 * tests. It cannot know whether what the identifiers name exists: that is up to the receiver.
 *
 * @throws RangeError when the data is not a valid message.
 */
export function parseIntegrationMessage(data: unknown): IntegrationMessage {
  const message = record('message', data);
  const { type } = message;
  switch (type) {
    case 'apply-effect':
      return {
        type,
        effectId: id('effect', message.effectId),
        definitionId: id('definition', message.definitionId),
        subject: subject(message.subject),
        cause: parseCause(message.cause),
        duration: message.duration === null ? null : duration(message.duration),
      };
    case 'remove-effects':
      return { type, select: selection(message.select), cause: parseCause(message.cause) };
    case 'change-health': {
      const amount = integer('amount', message.amount, -MAX_NUMBER);
      if (amount === 0) return invalid('amount');
      return {
        type,
        subject: subject(message.subject),
        amount,
        cause: parseCause(message.cause),
      };
    }
    case 'start-combat': {
      const characterIds = ids('characters', message.characterIds, 1);
      const enemies = list('enemies', message.enemies).map((enemy) => {
        const { participantId, definitionId } = record('enemy', enemy);
        return {
          participantId: id('participant', participantId),
          definitionId: id('definition', definitionId),
        };
      });
      if (enemies.length === 0) return invalid('enemies');
      distinct('participants', [
        ...characterIds,
        ...enemies.map(({ participantId }) => participantId),
      ]);
      return {
        type,
        combatId: id('combat', message.combatId),
        cause: parseCause(message.cause),
        characterIds,
        enemies,
        arenaId: id('arena', message.arenaId),
      };
    }
    case 'change-traversal':
      return {
        type,
        changeId: id('change', message.changeId),
        cause: parseCause(message.cause),
        coordinates: parseTraversalTiles(message.coordinates),
        effect: parseTraversalEffect(message.effect),
        rounds: message.rounds === null ? null : integer('rounds', message.rounds, 1),
      };
    case 'end-traversal-changes':
      return { type, cause: parseCause(message.cause) };
    case 'combat-ended':
      return {
        type,
        combatId: id('combat', message.combatId),
        cause: parseCause(message.cause),
        outcome: oneOf('outcome', message.outcome, ['victory', 'defeat', 'withdrawal']),
        rounds: integer('rounds', message.rounds, 0),
        characterIds: ids('characters', message.characterIds, 1),
        defeatedEnemyIds: ids('defeated enemies', message.defeatedEnemyIds, 0),
      };
    case 'building-completed':
      return { type, ...building(message), level: integer('level', message.level, 1) };
    case 'building-demolished':
      return { type, ...building(message) };
    case 'quest-milestone-reached':
      return {
        type,
        questId: id('quest', message.questId),
        milestoneId: id('milestone', message.milestoneId),
        line: oneOf('line', message.line, ['main', 'side']),
        characterIds: ids('characters', message.characterIds, 1),
      };
    default:
      return invalid('type');
  }
}

/** @throws RangeError when the data is not a cause. */
export function parseCause(data: unknown): Cause {
  const cause = record('cause', data);
  return { system: oneOf('system', cause.system, GAME_SYSTEMS), id: id('cause', cause.id) };
}

export const isSameCause = (a: Cause, b: Cause): boolean => a.system === b.system && a.id === b.id;

/** Internal. */
export function parseTraversalEffect(data: unknown): TraversalEffect {
  const { kind, amount } = record('traversal effect', data);
  if (kind === 'open' || kind === 'block') return { kind };
  if (kind !== 'cost') return invalid('traversal effect');
  return { kind, amount: integer('cost', amount, -MAX_NUMBER) };
}

/** Internal. */
export function parseTraversalTiles(data: unknown): HexCoordinate[] {
  const coordinates = list('coordinates', data).map(coordinate);
  if (coordinates.length === 0) return invalid('coordinates');
  distinct('coordinates', coordinates.map(hexKey));
  return coordinates;
}

/** The same form as the identifiers of characters. */
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const MAX_NUMBER = 1_000_000;

function building(data: Data) {
  return {
    buildingId: id('building', data.buildingId),
    definitionId: id('definition', data.definitionId),
    place: place(data.place),
  };
}

function place(data: unknown): BuildingPlace {
  const { kind, siteId, coordinate: at } = record('place', data);
  if (kind === 'settlement') return { kind, siteId: id('site', siteId) };
  return kind === 'field' ? { kind, coordinate: coordinate(at) } : invalid('place');
}

function subject(data: unknown): EffectSubject {
  const { kind, characterId, combatId, participantId } = record('subject', data);
  if (kind === 'character') return { kind, characterId: id('character', characterId) };
  if (kind !== 'enemy') return invalid('subject');
  return {
    kind,
    combatId: id('combat', combatId),
    participantId: id('participant', participantId),
  };
}

function selection(data: unknown): RemoveEffectsRequest['select'] {
  const select = record('selection', data);
  const { by } = select;
  switch (by) {
    case 'effect':
      return { by, effectId: id('effect', select.effectId) };
    case 'cause':
      return { by, cause: parseCause(select.cause) };
    case 'definition':
      return {
        by,
        definitionId: id('definition', select.definitionId),
        subject: subject(select.subject),
      };
    default:
      return invalid('selection');
  }
}

function duration(data: unknown) {
  const { clock, rounds } = record('duration', data);
  return {
    clock: oneOf('clock', clock, ['world', 'combat']),
    rounds: integer('rounds', rounds, 1),
  };
}

function coordinate(data: unknown): HexCoordinate {
  const { q, r } = record('coordinate', data);
  return hexCoordinate(q as number, r as number);
}

function record(name: string, value: unknown): Data {
  return isRecord(value) ? value : invalid(name);
}

function list(name: string, value: unknown): unknown[] {
  return Array.isArray(value) ? Array.from<unknown>(value) : invalid(name);
}

function id(name: string, value: unknown): string {
  return typeof value === 'string' && IDENTIFIER.test(value) ? value : invalid(`${name} id`);
}

function ids(name: string, value: unknown, minimum: number): string[] {
  const values = list(name, value).map((each) => id(name, each));
  if (values.length < minimum) return invalid(name);
  distinct(name, values);
  return values;
}

function distinct(name: string, values: readonly string[]): void {
  if (new Set(values).size !== values.length) invalid(`${name}: one is repeated`);
}

function integer(name: string, value: unknown, minimum: number): number {
  const isValid = typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
  return isValid && value <= MAX_NUMBER ? value + 0 : invalid(name);
}

function oneOf<T extends string>(name: string, value: unknown, options: readonly T[]): T {
  return options.find((option) => option === value) ?? invalid(name);
}

function invalid(name: string): never {
  throw new RangeError(`Invalid integration message: ${name}`);
}
