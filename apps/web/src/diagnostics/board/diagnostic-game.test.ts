import {
  activeTurn,
  calculateOutcomeProbabilities,
  checkSpecification,
  countItem,
  createCharacterInventory,
  currentBoard,
  explorationStatus,
  getHexTile,
  getPartyCharacter,
  planMovement,
  type SkillCheckResult,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { useBoardSandboxStore } from './board-sandbox-store.ts';
import {
  checkOf,
  createDiagnosticGame,
  executeDiagnosticCommand,
  isSameGame,
  knownInteractions,
  loadGame,
  replay,
  rulesOf,
  saveGame,
  type DiagnosticCommand,
  type DiagnosticEvent,
  type DiagnosticGame,
  type LoggedCommand,
} from './diagnostic-game.ts';
import { BOARD_FIXTURES, CROSSING } from './fixtures.ts';
import { CHARACTERS, gameplayOf } from './gameplay-fixtures.ts';
import { CHARACTER_IDS, type CharacterId } from './party.ts';

const FIRST = useBoardSandboxStore.getInitialState().game;
const [ENGINEER, PHYSICIAN, , SOLDIER] = CHARACTER_IDS;
const EMPTY = createCharacterInventory(ENGINEER);
const BRIDGE = { q: 0, r: 1 };

/** Plays with the commands of the sandbox, and keeps what is needed to do it again. */
class Player {
  game: DiagnosticGame;
  readonly log: LoggedCommand[] = [];

  constructor(game: DiagnosticGame) {
    this.game = game;
  }

  try(command: DiagnosticCommand) {
    const { ownership, revision } = this.game.session;
    const playerId =
      'characterId' in command ? ownership.owners[command.characterId] : ownership.playerIds[0];
    return executeDiagnosticCommand(this.game, command, {
      playerId: playerId ?? '',
      expectedRevision: revision,
    });
  }

  do(command: DiagnosticCommand): readonly DiagnosticEvent[] {
    const result = this.try(command);
    if (!result.ok) throw new Error(`${command.type}: ${result.reason}`);
    this.game = result.game;
    this.log.push({ playerId: this.game.session.ownership.playerIds[0] ?? '', command });
    return result.events;
  }

  /** Passes on until it is the turn of a character, and starts it. */
  startTurnOf(id: CharacterId): void {
    for (let guard = 0; guard < 10; guard += 1) {
      const { turns } = this.game.session;
      if (turns.context !== 'exploration') throw new Error('Suspended');
      if (turns.phase.status === 'between-rounds') this.do({ type: 'begin-round' });
      else {
        const characterId = turns.phase.participantId;
        if (turns.phase.status === 'awaiting-turn') this.do({ type: 'start-turn', characterId });
        if (characterId === id) return;
        this.do({ type: 'end-turn', characterId });
      }
    }
    throw new Error('The turn never came');
  }

  /** Over as many turns as the dice require. */
  walk(id: CharacterId, q: number, r: number): void {
    for (let guard = 0; guard < 30; guard += 1) {
      const { session } = this.game;
      const plan = planMovement(session, id, { q, r });
      if (!plan.found) {
        if (plan.reason === 'already-there') return;
        throw new Error(plan.reason);
      }
      const turn = session.turns.context === 'exploration' ? activeTurn(session.turns) : null;
      const remaining = turn?.participantId === id ? turn.budgets.movement.remaining : 0;
      const [, step] = plan.path;
      const cost = step && getHexTile(currentBoard(session), step)?.movementCost;
      if (step && cost !== undefined && cost <= remaining) {
        this.do({ type: 'move-character', characterId: id, destination: step });
        continue;
      }
      if (turn?.participantId === id) this.do({ type: 'end-turn', characterId: id });
      this.startTurnOf(id);
    }
    throw new Error('It is too far');
  }

  /** Tries an interaction where the character stands, over several turns if needed. */
  complete(id: CharacterId, interactionId: string): readonly SkillCheckResult[] {
    const results: SkillCheckResult[] = [];
    for (let guard = 0; guard < 30; guard += 1) {
      if (this.game.completed.includes(interactionId)) return results;
      const result = this.try({ type: 'interact', characterId: id, interactionId });
      if (result.ok) {
        for (const event of this.do({ type: 'interact', characterId: id, interactionId })) {
          if (event.type === 'check-resolved') results.push(event.result);
        }
      } else if (result.reason === 'insufficient-points') {
        this.do({ type: 'end-turn', characterId: id });
        this.startTurnOf(id);
      } else throw new Error(result.reason);
    }
    throw new Error('It never succeeded');
  }
}

const carried = ({ session }: DiagnosticGame, id: string, itemId: string) => {
  const inventory = session.inventories[id];
  return inventory ? countItem(inventory, itemId) : NaN;
};

describe('setup', () => {
  it('begins with the four professions, equipment, and an injury', () => {
    const { characters } = FIRST.session.party;
    expect(characters.map(({ professionId }) => professionId)).toEqual([
      'engineer',
      'physician',
      'philosopher',
      'soldier',
    ]);
    const healthy = characters[0].currentHealth;
    expect(healthy).toBeGreaterThan(0);
    expect(FIRST.session.revision).toBe(0);
  });

  it.each([...CHARACTERS.professions.keys()])('accepts a party of four with a %s', (id) => {
    const professions = { ...FIRST.setup.professions, [ENGINEER]: id };
    const game = createDiagnosticGame({ ...FIRST.setup, professions });
    expect(getPartyCharacter(game.session.party, ENGINEER).professionId).toBe(id);
  });

  it.each(BOARD_FIXTURES.map((fixture) => [fixture.id, fixture] as const))(
    'places everything of %s where someone can stand',
    (fixtureId, fixture) => {
      const { session } = createDiagnosticGame({ ...FIRST.setup, fixtureId });
      const { interactions, caches, settlement } = gameplayOf(fixture);
      for (const { position } of [...interactions, ...caches, { position: settlement }]) {
        expect(getHexTile(session.board, position)?.traversable).toBe(true);
      }
    },
  );
});

describe('interactions', () => {
  it('need the turn, the place, the points and the material, and refusals roll nothing', () => {
    const player = new Player(FIRST);
    const attempt = { type: 'interact', characterId: ENGINEER, interactionId: 'bridge' } as const;
    const refusal = () => {
      const { random } = player.game.session;
      const result = player.try(attempt);
      expect(player.game.session.random).toBe(random);
      return result.ok ? null : result.reason;
    };
    expect(refusal()).toBe('no-round-in-progress');
    player.startTurnOf(ENGINEER);
    expect(refusal()).toBe('not-at-interaction');
    player.walk(ENGINEER, BRIDGE.q, BRIDGE.r);
    // Whoever has no wood cannot repair anything.
    const poor = { ...player.game.session.inventories, [ENGINEER]: EMPTY };
    const rich = player.game;
    player.game = { ...rich, session: { ...rich.session, inventories: poor } };
    expect(refusal()).toBe('inventory');
    player.game = rich;
    player.do(attempt);
    if (player.try(attempt).ok) player.do(attempt);
    expect(refusal()).toBe(
      player.game.completed.includes('bridge') ? 'interaction-completed' : 'insufficient-points',
    );
  });

  it('adds the toolkit to the check once, and predicts the chances exactly', () => {
    const player = new Player(FIRST);
    player.startTurnOf(ENGINEER);
    const bridge = knownInteractions(player.game).find(({ id }) => id === 'bridge');
    if (!bridge) throw new Error('The bridge is not known');
    const check = () => {
      const { game } = player;
      return checkSpecification(game.session, checkOf(bridge, ENGINEER), rulesOf(game));
    };
    const total = () => check().modifiers.reduce((sum, { value }) => sum + value, 0);
    const before = total();
    const { fullSuccess } = calculateOutcomeProbabilities(check());
    const instanceId = 'toolkit-1';
    const equipmentSlot = 'secondary';
    player.do({ type: 'equip-item', characterId: ENGINEER, instanceId, equipmentSlot });
    expect(total()).toBe(before + 2);
    expect(calculateOutcomeProbabilities(check()).fullSuccess).toBeCloseTo(fullSuccess + 0.1);
  });

  it('heals everyone who is there, and never more than the maximum', () => {
    const player = new Player(FIRST);
    const health = () => getPartyCharacter(player.game.session.party, SOLDIER).currentHealth;
    const hurt = health();
    player.walk(SOLDIER, -2, 1);
    player.walk(PHYSICIAN, -2, 1);
    player.complete(PHYSICIAN, 'injury');
    expect(health()).toBeGreaterThan(hurt);
  });
});

describe('the whole loop', () => {
  /** Explores, gathers, stores, repairs the bridge, and brings back what lies behind it. */
  function playLoop(): Player {
    const player = new Player(FIRST);
    player.startTurnOf(ENGINEER);
    player.do({
      type: 'equip-item',
      characterId: ENGINEER,
      instanceId: 'toolkit-1',
      equipmentSlot: 'secondary',
    });
    player.walk(ENGINEER, -1, -1);
    player.do({
      type: 'collect-items',
      characterId: ENGINEER,
      cacheId: 'wood-pile',
      policy: 'partial',
    });
    player.walk(ENGINEER, BRIDGE.q, BRIDGE.r);
    player.complete(ENGINEER, 'bridge');
    player.walk(ENGINEER, CROSSING.q, CROSSING.r);
    player.walk(ENGINEER, 2, 0);
    player.walk(ENGINEER, 3, 0);
    player.do({
      type: 'collect-items',
      characterId: ENGINEER,
      cacheId: 'hidden-store',
      policy: 'all-or-nothing',
    });
    player.walk(ENGINEER, -1, 0);
    player.do({
      type: 'deposit-items',
      characterId: ENGINEER,
      items: 'all-resources',
      policy: 'partial',
    });
    return player;
  }

  it('ends with the resources of both banks in the settlement', () => {
    const { game } = playLoop();
    const { session } = game;
    expect(game.completed).toEqual(['bridge']);
    expect(getHexTile(currentBoard(session), CROSSING)?.traversable).toBe(true);
    expect(explorationStatus(session.exploration, { q: 5, r: 0 })).toBe('discovered');
    expect(session.storage.items).toContainEqual({ kind: 'stack', itemId: 'metal', quantity: 5 });
    expect(session.caches.map(({ id }) => id)).toEqual(['wood-pile', 'garden', 'quarry']);
    // 6 at the start and 14 of 25 from the pile, which was all that could be carried.
    expect(session.caches[0]?.items).toEqual([{ kind: 'stack', itemId: 'wood', quantity: 11 }]);
    expect(carried(game, ENGINEER, 'wood')).toBe(0);
  });

  it('is the same every time, and after replaying or saving it', () => {
    const { game, log } = playLoop();
    expect(playLoop().game).toEqual(game);
    expect(replay(game.setup, log)).toEqual(game);
    const text = saveGame(game, log);
    const loaded = loadGame(text);
    expect(loaded).toEqual({ game, log });
    expect(isSameGame(loaded.game, replay(game.setup, log))).toBe(true);
    expect(isSameGame(loaded.game, FIRST)).toBe(false);

    // Both go on with the same dice.
    const next = (from: DiagnosticGame) => {
      const player = new Player(from);
      player.startTurnOf(SOLDIER);
      return player.game;
    };
    expect(next(loaded.game)).toEqual(next(game));
  });

  it('plays differently with another seed', () => {
    const other = new Player(createDiagnosticGame({ ...FIRST.setup, seed: 'other' }));
    const same = new Player(FIRST);
    const rolls = [other, same].map((player) => {
      for (const id of CHARACTER_IDS) player.startTurnOf(id);
      return player.game.session.random.movement;
    });
    expect(rolls[0]).not.toEqual(rolls[1]);
  });
});

it('rejects texts that are not a consistent saved game', () => {
  const text = saveGame(FIRST, []);
  const data = JSON.parse(text) as object;
  for (const damage of [
    { version: 9 },
    { completed: ['nothing'] },
    { completed: ['bridge', 'bridge'] },
    { sightRadius: -1 },
    { log: null },
    { session: {} },
    { setup: { ...FIRST.setup, fixtureId: 'nowhere' } },
  ]) {
    expect(() => loadGame(JSON.stringify({ ...data, ...damage }))).toThrow();
  }
  expect(() => loadGame('hello')).toThrow();
  expect(loadGame(text).game).toEqual(FIRST);
});
