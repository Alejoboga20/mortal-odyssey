import {
  BASIC_RESOURCES,
  createCharacter,
  createCharacterCatalog,
  createEncounterCatalog,
  createEncounters,
  createGameSession,
  createHexBoard,
  createItemCatalog,
  createParty,
  createRandom,
  distributeCharacters,
  executeEncounterCommand,
  executeSessionCommand,
  handleEncounterEvent,
  hexesInRadius,
  applySessionRequest,
  currentBoard,
  getHexTile,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_INVENTORY_CAPACITY,
  updateEncounters,
  type EncounterCommand,
  type EncounterContext,
  type EncounterState,
  type EncounterSuccess,
  type GameSession,
  type HexCoordinate,
  type IntegrationEvent,
  type SessionCommand,
  type SessionEvent,
  type SessionRules,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import {
  CHARACTER_DEFINITIONS,
  REFERENCE_ENCOUNTER_CONTENT,
  REFERENCE_ENCOUNTER_PLACEMENTS,
} from '../../src/index.js';

const characters = createCharacterCatalog(CHARACTER_DEFINITIONS);
const items = createItemCatalog(BASIC_RESOURCES, PROVISIONAL_EQUIPMENT_SLOTS);
const catalog = createEncounterCatalog(REFERENCE_ENCOUNTER_CONTENT, { items, characters });
const RIVER = { q: 2, r: 0 };
const rules: SessionRules = {
  characters,
  items,
  carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
  turn: {
    movement: { id: 'test', dice: { count: 1, sides: 2, modifier: 10 } },
    action: { id: 'test', points: 2 },
  },
  sightRadius: 1,
  actionCosts: { collect: 0, exchange: 0, storage: 0, equipment: 0 },
};
const PARTY = ['engineer', 'philosopher', 'soldier', 'merchant'] as const;

/** A small coordinator: it carries out what a real one would, and nothing else. */
class Game {
  session: GameSession;
  state: EncounterState;
  readonly events: EncounterSuccess['events'][number][] = [];
  readonly context: EncounterContext = {
    catalog,
    rules,
    world: { buildings: [], facts: [], authorizedCharacterIds: [...PARTY] },
    actionCosts: { acceptQuest: 0, claimReward: 0 },
  };

  constructor(position: HexCoordinate = { q: 0, r: 0 }) {
    this.session = createGameSession(
      {
        scenarioId: 'reference',
        seed: 'reference',
        party: createParty(
          characters,
          PARTY.map((id) => createCharacter(characters, { id, name: id, professionId: id })),
        ),
        ownership: distributeCharacters(PARTY, ['ana']),
        board: createHexBoard(
          hexesInRadius({ q: 0, r: 0 }, 3).map((coordinate) => ({
            coordinate,
            terrainId: coordinate.q === RIVER.q ? 'water' : 'plains',
            elevation: 0,
            traversable: coordinate.q !== RIVER.q,
            movementCost: 1,
          })),
        ),
        positions: {
          engineer: position,
          philosopher: { q: 0, r: 0 },
          soldier: { q: 0, r: 0 },
          merchant: { q: 0, r: 0 },
        },
        settlement: { q: 0, r: 0 },
        caches: [{ id: 'pile', position, items: [{ kind: 'stack', itemId: 'wood', quantity: 6 }] }],
      },
      rules,
    );
    this.state = createEncounters(this.session, REFERENCE_ENCOUNTER_PLACEMENTS, catalog);
    this.keep(updateEncounters(this.state, this.session, this.context));
    this.play({ type: 'begin-round' });
    this.play({ type: 'start-turn', characterId: 'engineer' });
  }

  /** The next check has this natural roll. */
  roll(naturalRoll: number): this {
    for (let seed = 0; ; seed++) {
      const random = createRandom(`roll ${seed}`);
      const checks = random.serialize();
      if (random.nextInt(1, 20) !== naturalRoll) continue;
      this.session = { ...this.session, random: { ...this.session.random, checks } };
      return this;
    }
  }

  play(command: SessionCommand): void {
    const authority = { playerId: 'ana', expectedRevision: this.session.revision };
    const result = executeSessionCommand(this.session, command, authority, rules);
    if (!result.ok) throw new Error(JSON.stringify(result));
    this.session = result.session;
    for (const event of result.events) this.receive(event);
  }

  receive(event: IntegrationEvent | SessionEvent): void {
    this.keep(handleEncounterEvent(this.state, this.session, event, this.context));
  }

  do(command: EncounterCommand): EncounterSuccess {
    const authority = { playerId: 'ana', expectedRevision: this.session.revision };
    const result = executeEncounterCommand(
      this.state,
      this.session,
      command,
      authority,
      this.context,
    );
    if (!result.ok) throw new Error(JSON.stringify(result));
    this.keep(result);
    return result;
  }

  choose(encounterId: string, choiceId: string): EncounterSuccess {
    return this.do({
      type: 'choose-in-encounter',
      encounterId,
      choiceId,
      characterId: 'engineer',
      performerId: 'engineer',
      recipientId: 'engineer',
      participantIds: ['engineer', 'soldier'],
    });
  }

  keep({ session, state, events, requests }: EncounterSuccess): void {
    this.session = session;
    this.state = state;
    this.events.push(...events);
    for (const request of requests) {
      if (
        request.type === 'change-health' ||
        request.type === 'change-traversal' ||
        request.type === 'end-traversal-changes'
      ) {
        this.session = applySessionRequest(this.session, request, rules).session;
      }
    }
  }

  statusOf(id: string): string | undefined {
    return (
      this.state.encounters.find(({ encounterId }) => encounterId === id)?.status ??
      this.state.quests.find(({ questId }) => questId === id)?.status
    );
  }

  milestones(): string[] {
    return this.events.flatMap((event) =>
      event.type === 'quest-milestone-reached' ? [event.milestoneId] : [],
    );
  }

  carried(itemId: string): number {
    const slots = this.session.inventories.engineer?.slots ?? [];
    return slots.reduce(
      (sum, slot) => sum + (slot?.kind === 'stack' && slot.itemId === itemId ? slot.quantity : 0),
      0,
    );
  }
}

const built = (definitionId: string) =>
  ({
    type: 'building-completed',
    buildingId: `${definitionId}-1`,
    definitionId,
    place: { kind: 'settlement', siteId: 'site-1' },
    level: 1,
  }) as const;

it('is plain data that says of itself that it is not a campaign', () => {
  expect(JSON.parse(JSON.stringify(REFERENCE_ENCOUNTER_CONTENT))).toEqual(
    REFERENCE_ENCOUNTER_CONTENT,
  );
  const { encounters, quests } = REFERENCE_ENCOUNTER_CONTENT;
  for (const { id } of [...encounters, ...quests]) expect(id).toMatch(/^diagnostic-/);
});

describe('the reference encounters', () => {
  it.each([
    [20, 'resolved'],
    [12, 'resolved'],
    [2, 'in-progress'],
  ])('an inscription, read with a natural %i', (naturalRoll, status) => {
    const game = new Game({ q: 0, r: 1 }).roll(naturalRoll);
    game.choose('inscription-by-the-road', 'read');
    expect(game.statusOf('inscription-by-the-road')).toBe(status);
    expect(game.statusOf('storehouse-in-the-grove')).toBe(
      status === 'resolved' ? 'available' : 'undiscovered',
    );
  });

  it('timber that one character cannot carry', () => {
    const game = new Game({ q: 0, r: 1 }).roll(19);
    game.choose('inscription-by-the-road', 'read');
    game.play({ type: 'move-character', characterId: 'engineer', destination: { q: -1, r: 2 } });
    game.choose('storehouse-in-the-grove', 'take-timber');
    expect(game.carried('wood')).toBe(20);
    expect(game.session.caches.at(-1)?.items).toEqual([
      { kind: 'stack', itemId: 'wood', quantity: 5 },
    ]);
  });

  it('an ambush that combat decides', () => {
    const game = new Game({ q: -2, r: 0 });
    const { requests } = game.choose('ambush-in-the-pass', 'fight');
    const [request] = requests;
    if (request?.type !== 'start-combat') throw new Error('Expected a combat');
    const { combatId, cause, characterIds, enemies } = request;
    const event = {
      type: 'combat-ended',
      combatId,
      cause,
      outcome: 'victory',
      rounds: 2,
      characterIds,
      defeatedEnemyIds: enemies.map(({ participantId }) => participantId),
    } as const;
    game.receive(event);
    game.receive(event);
    expect(game.statusOf('ambush-in-the-pass')).toBe('resolved');
    expect(game.carried('metal')).toBe(3);
  });
});

describe('the reference quests', () => {
  it('a side quest with finite materials, and one with a deadline after it', () => {
    const game = new Game({ q: 0, r: -1 }).roll(19);
    game.play({
      type: 'collect-items',
      characterId: 'engineer',
      cacheId: 'pile',
      policy: 'partial',
    });
    game.choose('traveler-on-the-road', 'persuade');
    expect(game.statusOf('diagnostic-timber-for-the-bridge')).toBe('active');
    game.play({ type: 'move-character', characterId: 'engineer', destination: { q: 1, r: 0 } });
    // A complication takes the spare wood as well.
    game.roll(8).choose('bridge-over-the-river', 'repair');
    expect(game.carried('wood')).toBe(0);
    expect(getHexTile(currentBoard(game.session), RIVER)?.traversable).toBe(true);
    expect(game.milestones()).toEqual(['diagnostic-river-crossed']);
    const claim = {
      type: 'claim-quest-reward',
      questId: 'diagnostic-timber-for-the-bridge',
      rewardId: 'thanks',
      characterId: 'engineer',
    } as const;
    game.do(claim);
    expect(game.carried('stone')).toBe(6);
    expect(() => game.do(claim)).toThrow('reward-not-due');

    game.do({
      type: 'accept-quest',
      questId: 'diagnostic-village-defense',
      characterId: 'engineer',
    });
    for (let round = 0; round < 5; round++) {
      expect(game.statusOf('diagnostic-village-defense')).toBe('active');
      if (round > 0) {
        game.play({ type: 'begin-round' });
        game.play({ type: 'start-turn', characterId: 'engineer' });
      }
      game.play({ type: 'end-turn', characterId: 'engineer' });
      for (const characterId of PARTY.slice(1)) {
        game.play({ type: 'start-turn', characterId });
        game.play({ type: 'end-turn', characterId });
      }
    }
    expect(game.statusOf('diagnostic-village-defense')).toBe('failed');
    // The textiles of the first reward are enough for the alternative.
    expect(game.statusOf('diagnostic-shelter-the-refugees')).toBe('completed');
  });

  it('a main milestone behind a building', () => {
    const game = new Game();
    expect(game.milestones()).toEqual([]);
    game.receive(built('defensive-wall'));
    expect(game.milestones()).toEqual([]);
    game.receive(built('harbor'));
    game.receive(built('harbor'));
    expect(game.milestones()).toEqual(['diagnostic-ship-departs']);
    expect(game.events).toContainEqual(
      expect.objectContaining({ line: 'main', characterIds: [...PARTY] }),
    );
  });
});
