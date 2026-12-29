import { isRecord } from '../board/board.js';
import {
  deserializeExploration,
  deserializeHexBoard,
  hexCoordinate,
  serializeHexBoard,
  type HexBoardData,
} from '../board/index.js';
import {
  deserializeOwnership,
  deserializeParty,
  serializeParty,
  type CharacterId,
  type PartyData,
} from '../characters/index.js';
import { parseTraversalEffect, parseTraversalTiles } from '../integration/parse.js';
import { parseCause, type TraversalChange } from '../integration/index.js';
import {
  deserializeCharacterInventory,
  deserializeSettlementStorage,
  serializeCharacterInventory,
  serializeSettlementStorage,
  type CharacterInventoryData,
  type ItemEntry,
  type SettlementStorageData,
} from '../inventory/index.js';
import { restoreRandom } from '../random/index.js';
import { deserializeTurns, startDuration } from '../turns/index.js';
import { checkedSession } from './create.js';
import type { GameSession, SessionRules } from './types.js';

export const SESSION_DATA_VERSION = 1;

/** The JSON-compatible form of a session. */
export interface GameSessionData extends Omit<
  GameSession,
  'party' | 'board' | 'inventories' | 'storage'
> {
  readonly version: typeof SESSION_DATA_VERSION;
  readonly party: PartyData;
  readonly board: HexBoardData;
  readonly inventories: Readonly<Record<CharacterId, CharacterInventoryData>>;
  readonly storage: SettlementStorageData;
}

export function serializeSession(session: GameSession): GameSessionData {
  return {
    version: SESSION_DATA_VERSION,
    ...session,
    party: serializeParty(session.party),
    board: serializeHexBoard(session.board),
    inventories: mapValues(session.inventories, serializeCharacterInventory),
    storage: serializeSettlementStorage(session.storage),
  };
}

/**
 * Restores a session from parsed JSON, which is not trusted. Rolls nothing: generators continue
 * where they were, and what was resolved stays resolved.
 *
 * @throws RangeError or TypeError when the data is not a consistent session of a supported version.
 */
export function deserializeSession(data: unknown, rules: SessionRules): GameSession {
  const session = record('session', data);
  if (session.version !== SESSION_DATA_VERSION) {
    throw new RangeError(`Unsupported session data version ${JSON.stringify(session.version)}`);
  }
  const party = deserializeParty(rules.characters, session.party);
  const turns = deserializeTurns(session.turns);
  if (turns.context === 'combat') return invalid('turns');
  const random = record('random', session.random);
  return checkedSession(
    {
      scenarioId: text('scenario', session.scenarioId),
      seed: text('seed', session.seed),
      revision: session.revision as number,
      party,
      ownership: deserializeOwnership(
        party.characters.map(({ id }) => id),
        session.ownership,
      ),
      turns,
      board: deserializeHexBoard(session.board),
      traversalChanges: list('traversal changes', session.traversalChanges).map(traversalChange),
      exploration: deserializeExploration(session.exploration),
      positions: mapValues(record('positions', session.positions), coordinate),
      settlement: coordinate(session.settlement),
      inventories: mapValues(record('inventories', session.inventories), (inventory) =>
        deserializeCharacterInventory(inventory, rules.items),
      ),
      storage: deserializeSettlementStorage(session.storage, rules.items),
      caches: list('caches', session.caches).map((cache) => {
        const { id, position, items } = record('cache', cache);
        return {
          id: text('cache', id),
          position: coordinate(position),
          // checkedSession checks every item.
          items: list('items', items) as ItemEntry[],
        };
      }),
      random: {
        movement: restoreRandom(random.movement).serialize(),
        checks: restoreRandom(random.checks).serialize(),
      },
    },
    rules,
  );
}

function traversalChange(data: unknown): TraversalChange {
  const { changeId, cause, coordinates, effect, duration } = record('traversal change', data);
  return {
    changeId: text('traversal change', changeId),
    cause: parseCause(cause),
    coordinates: parseTraversalTiles(coordinates),
    effect: parseTraversalEffect(effect),
    duration: duration === null ? null : worldDuration(record('duration', duration)),
  };
}

function worldDuration({ clock, startedAt, rounds }: Record<string, unknown>) {
  const isPast = Number.isSafeInteger(startedAt) && (startedAt as number) >= 0;
  if (clock !== 'world' || !isPast) return invalid('duration');
  return startDuration({ kind: 'world', elapsedRounds: startedAt as number }, rounds as number);
}

function coordinate(data: unknown) {
  const { q, r } = record('coordinate', data);
  return hexCoordinate(q as number, r as number);
}

function mapValues<T, Result>(
  values: Readonly<Record<string, T>>,
  change: (value: T) => Result,
): Record<string, Result> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, change(value)]));
}

function record(name: string, value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : invalid(name);
}

function list(name: string, value: unknown): unknown[] {
  return Array.isArray(value) ? Array.from<unknown>(value) : invalid(name);
}

function text(name: string, value: unknown): string {
  return typeof value === 'string' && value !== '' ? value : invalid(name);
}

function invalid(name: string): never {
  throw new RangeError(`Invalid session data: ${name}`);
}
