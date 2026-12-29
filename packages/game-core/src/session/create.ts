import {
  createExploration,
  hasHexTile,
  hexCoordinate,
  hexKey,
  parseHexKey,
  type HexBoard,
  type HexCoordinate,
} from '../board/index.js';
import {
  deserializeOwnership,
  type CharacterId,
  type CharacterOwnership,
  type Party,
} from '../characters/index.js';
import {
  assertUniqueOwnership,
  createCharacterInventory,
  createSettlementStorage,
  type CharacterInventory,
} from '../inventory/index.js';
import { validEntry } from '../inventory/entries.js';
import { createRandomStream, restoreRandom } from '../random/index.js';
import { createExplorationTurns } from '../turns/index.js';
import { itemHolders } from './items.js';
import { characterStatistics } from './statistics.js';
import { ofCharacter } from './transitions.js';
import type { GameSession, ItemCache, SessionRules } from './types.js';
import { checkTraversalChanges, updateVisibility } from './world.js';

/** What a session begins with. */
export interface SessionSetup {
  readonly scenarioId: string;
  readonly seed: string;
  readonly party: Party;
  readonly ownership: CharacterOwnership;
  readonly board: HexBoard;
  readonly positions: Readonly<Record<CharacterId, HexCoordinate>>;
  readonly settlement: HexCoordinate;
  /** Whoever is left out begins with nothing. */
  readonly inventories?: Readonly<Record<CharacterId, CharacterInventory>>;
  readonly caches?: readonly ItemCache[];
}

/**
 * A session before its first round. The order of the party is the order of turns, which is
 * provisional.
 *
 * @throws RangeError when the parts are invalid or do not fit together.
 */
export function createGameSession(setup: SessionSetup, rules: SessionRules): GameSession {
  const ids = setup.party.characters.map(({ id }) => id);
  const { scenarioId, seed, party, ownership, board, positions, settlement } = setup;
  const stream = (name: string) => createRandomStream(seed, ['exploration', name]).serialize();
  const session: GameSession = {
    scenarioId,
    seed,
    revision: 0,
    party,
    ownership,
    turns: createExplorationTurns(ids.map((participantId) => ({ participantId, eligible: true }))),
    board,
    traversalChanges: [],
    exploration: createExploration(),
    positions,
    settlement,
    inventories: Object.fromEntries(
      ids.map((id) => [id, setup.inventories?.[id] ?? createCharacterInventory(id)]),
    ),
    storage: createSettlementStorage(),
    caches: setup.caches ?? [],
    random: { movement: stream('movement'), checks: stream('checks') },
  };
  return updateVisibility(checkedSession(session, rules), rules);
}

/**
 * Internal. Checks what no single module can: that the parts belong together.
 *
 * @throws RangeError
 */
export function checkedSession(session: GameSession, rules: SessionRules): GameSession {
  const { board, party, positions, inventories, caches, revision } = session;
  const invalid = (what: string): never => {
    throw new RangeError(`Invalid session: ${what}`);
  };
  if (session.scenarioId.trim() === '') invalid('it needs a scenario');
  if (!Number.isSafeInteger(revision) || revision < 0) invalid('revision');

  const ids = party.characters.map(({ id }) => id);
  const isAboutParty = (keys: readonly string[]) =>
    keys.length === ids.length && ids.every((id) => keys.includes(id));
  deserializeOwnership(ids, session.ownership);
  const { participants } =
    session.turns.context === 'exploration' ? session.turns : session.turns.exploration;
  if (!isAboutParty(participants.map(({ participantId }) => participantId))) {
    invalid('the turns are not those of the party');
  }
  if (!isAboutParty(Object.keys(positions))) invalid('every character needs a position');
  if (!isAboutParty(Object.keys(inventories))) invalid('every character needs an inventory');
  for (const id of ids) {
    if (ofCharacter(inventories, id).characterId !== id) invalid(`the inventory of ${id}`);
    // Throws for modifiers of items that the characters do not know.
    characterStatistics(session, id, rules);
  }

  // Movement points have no fractions.
  for (const { coordinate, movementCost } of board.tiles.values()) {
    if (!Number.isInteger(movementCost)) invalid(`the cost of ${hexKey(coordinate)}`);
  }
  const places = [
    session.settlement,
    ...Object.values(positions),
    ...caches.map((c) => c.position),
  ];
  for (const place of places) {
    if (!hasHexTile(board, place)) invalid(`there is no tile at ${hexKey(place)}`);
  }
  for (const key of Object.keys(session.exploration)) {
    const coordinate = parseHexKey(key);
    if (!coordinate || !hasHexTile(board, coordinate)) invalid(`there is no tile at ${key}`);
  }
  checkTraversalChanges(board, session.traversalChanges);

  if (new Set(caches.map(({ id }) => id)).size !== caches.length) invalid('a cache is repeated');
  if (caches.some(({ items }) => items.length === 0)) invalid('a cache is empty');
  assertUniqueOwnership(itemHolders(session));
  restoreRandom(session.random.movement);
  restoreRandom(session.random.checks);
  return {
    ...session,
    settlement: hexCoordinate(session.settlement.q, session.settlement.r),
    caches: caches.map(({ id, position, items }) => ({
      id,
      position: hexCoordinate(position.q, position.r),
      items: items.map((item) => validEntry(item, rules.items)),
    })),
  };
}
