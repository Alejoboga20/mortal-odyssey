import {
  currentParticipant,
  type HexCoordinate,
  type HexTileUpdate,
} from '@mortal-odyssey/game-core';
import { create } from 'zustand';

import { isSameHex } from '../../features/board-rendering/index.ts';
import type { LocalPlayerSlot } from '../../input/index.ts';
import {
  createDiagnosticGame,
  executeDiagnosticCommand,
  loadGame,
  saveGame,
  type DiagnosticCommand,
  type DiagnosticEvent,
  type DiagnosticGame,
  type DiagnosticRefusal,
  type GameSetup,
  type LoggedCommand,
} from './diagnostic-game.ts';
import { DEFAULT_FIXTURE, type BoardFixture } from './fixtures.ts';
import {
  DEFAULT_GAME_SEED,
  DEFAULT_PROFESSIONS,
  DEFAULT_SIGHT_RADIUS,
} from './gameplay-fixtures.ts';
import {
  assignCharacter,
  CHARACTER_IDS,
  dealCharacters,
  nextCharacter,
  ownerOf,
  playerIdOf,
  type CharacterId,
  type PlayerCount,
} from './party.ts';
import {
  DEFAULT_SEED,
  roll,
  startDice,
  type DiceSession,
  type SandboxDiceSpec,
} from './sandbox-dice.ts';
import { actionHere, turnStep } from './turn-step.ts';

/** What directions on the keyboard, the directional pad and the left stick move. */
export const DIRECTION_MODES = ['cursor', 'camera'] as const;
export type DirectionMode = (typeof DIRECTION_MODES)[number];

export interface SandboxView {
  readonly arePanelsOpen: boolean;
  readonly coordinates: boolean;
  readonly costs: boolean;
  readonly selection: boolean;
  readonly reachability: boolean;
  readonly unreachable: boolean;
  readonly path: boolean;
  readonly decorations: boolean;
  readonly models: boolean;
  readonly boundary: boolean;
  /** Debug: shows what the party does not know. Movement is planned without it all the same. */
  readonly wholeBoard: boolean;
}

/** Sampled from the renderer and the camera a few times per second, never per frame. */
export interface SceneSample {
  readonly tileCount: number;
  readonly framesPerSecond: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly zoom: number;
  readonly azimuthDegrees: number;
  readonly elevationDegrees: number;
}

/** For the animation of a token. The character is already at the end of the path. */
export interface CompletedMove {
  readonly characterId: CharacterId;
  readonly path: readonly HexCoordinate[];
}

export interface LoggedEvent {
  /** Counts from 1 since the game began. */
  readonly number: number;
  /** Of the session after the command. */
  readonly revision: number;
  readonly event: DiagnosticEvent;
}

/** Why the last command did nothing. */
export type Problem =
  | { readonly kind: 'refused'; readonly refusal: DiagnosticRefusal }
  | { readonly kind: 'error'; readonly message: string };

/** What there is: see docs/INTERACTIVE_BOARD_SANDBOX.md#state. */
interface LogicalState {
  /** Everything that game-core and the diagnostic interactions decide. */
  game: DiagnosticGame;
  /** Every command that was carried out, to play the game again. */
  log: readonly LoggedCommand[];
  dice: DiceSession;
}

/** How it is shown and operated. Losing it would lose nothing of the above. */
interface PresentationState {
  /**
   * Whom the panels show and the controls belong to. Follows the turn, and can be changed to look
   * at others. It does not say whose turn it is: the session does.
   */
  activeCharacter: CharacterId;
  /** The destination, and the tile that the panel describes. */
  selected: HexCoordinate | null;
  /** Newest first. */
  events: readonly LoggedEvent[];
  problem: Problem | null;
  /** Cancelling with nothing selected offers it, and confirming accepts. */
  isEndOfTurnOffered: boolean;
  directionMode: DirectionMode;
  hovered: HexCoordinate | null;
  /** Where the active player's device is on the board. Null until it is used. */
  cursor: HexCoordinate | null;
  lastMove: CompletedMove | null;
  diceSpec: SandboxDiceSpec;
  view: SandboxView;
  /** What became of the 3D models of the board. */
  modelStatus: string;
  /** Null while nothing is rendered. */
  sample: SceneSample | null;
}

interface SandboxActions {
  /**
   * The only way to change the session. Issued by the player who controls the active character.
   * Returns whether it was carried out; otherwise `problem` says why not.
   */
  dispatch: (command: DiagnosticCommand) => boolean;
  /** Begins another game. Players and whatever is not named stay. */
  startGame: (changes?: Partial<GameSetup>) => boolean;
  save: () => string;
  /** Replaces the game with a saved one, without rolling anything again. */
  load: (text: string) => boolean;

  chooseFixture: (fixture: BoardFixture) => void;
  /** Begins the same game again. Players and the dice tester stay. */
  resetBoard: () => void;
  resetExploration: () => void;
  setSightRadius: (radius: number) => void;
  changeTile: (update: HexTileUpdate) => void;

  /** Deals the characters again. Their state stays. */
  setPlayerCount: (count: PlayerCount) => void;
  assignCharacter: (id: CharacterId, player: LocalPlayerSlot) => void;
  activateCharacter: (id: CharacterId) => void;
  /** For the active player, among their own characters. */
  activateNextCharacter: () => void;

  /** Begins the round, or begins or ends a turn: whatever comes next. */
  advanceTurn: () => void;
  /** Moves the active character to the selected tile, if that is possible. */
  confirmMove: () => void;
  /** One button for everything: see docs/GAMEPLAY_SANDBOX_INTEGRATION.md#controls. */
  confirm: () => void;
  cancel: () => void;

  setDiceSpec: (changes: Partial<SandboxDiceSpec>) => void;
  /** @throws RangeError when game-core does not accept the seed. */
  resetDice: (seed: string) => void;
  roll: () => void;

  setDirectionMode: (mode: DirectionMode) => void;
  hover: (coordinate: HexCoordinate | null) => void;
  select: (coordinate: HexCoordinate | null) => void;
  moveCursor: (coordinate: HexCoordinate) => void;
  updateView: (changes: Partial<SandboxView>) => void;
  setModelStatus: (status: string) => void;
  setSample: (sample: SceneSample | null) => void;
}

export type BoardSandboxState = LogicalState & PresentationState & SandboxActions;

/** The player whose device controls the board: whoever controls the active character. */
export const activeSlot = ({
  game,
  activeCharacter,
}: Pick<BoardSandboxState, 'game' | 'activeCharacter'>): LocalPlayerSlot =>
  ownerOf(game.session.ownership, activeCharacter);

const EVENT_LIMIT = 200;

/** Coordinates of a game that was replaced mean nothing in the next one. */
const NOTHING_POINTED_AT = {
  hovered: null,
  selected: null,
  cursor: null,
  lastMove: null,
  isEndOfTurnOffered: false,
};

const FIRST_GAME = createDiagnosticGame({
  fixtureId: DEFAULT_FIXTURE.id,
  professions: Object.fromEntries(
    CHARACTER_IDS.map((id, index) => [id, DEFAULT_PROFESSIONS[index] ?? DEFAULT_PROFESSIONS[0]]),
  ) as GameSetup['professions'],
  seed: DEFAULT_GAME_SEED,
  ownership: dealCharacters(1),
  sightRadius: DEFAULT_SIGHT_RADIUS,
});

/** Whose turn it is, or null between rounds. */
function participantOf({ session }: DiagnosticGame): CharacterId | null {
  if (session.turns.context !== 'exploration') return null;
  const participant = currentParticipant(session.turns);
  return CHARACTER_IDS.find((id) => id === participant) ?? null;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Coordinates the systems of the Board Sandbox. Shared by the panels (DOM), the scene (WebGL) and
 * the controls. In memory only, and independent of what is mounted, so full screen, graphics settings
 * and other pages do not affect it.
 */
export const useBoardSandboxStore = create<BoardSandboxState>()((set, get) => {
  const fail = (error: unknown): false => {
    set({ problem: { kind: 'error', message: messageOf(error) } });
    return false;
  };
  return {
    game: FIRST_GAME,
    log: [],
    dice: startDice(DEFAULT_SEED),

    activeCharacter: 'character-1',
    selected: null,
    events: [],
    problem: null,
    isEndOfTurnOffered: false,
    directionMode: 'cursor',
    hovered: null,
    cursor: null,
    lastMove: null,
    diceSpec: { count: 1, sides: 6, modifier: 0 },
    view: {
      arePanelsOpen: true,
      coordinates: false,
      costs: true,
      selection: true,
      reachability: true,
      unreachable: false,
      path: true,
      decorations: true,
      models: true,
      boundary: false,
      wholeBoard: false,
    },
    modelStatus: 'none',
    sample: null,

    dispatch: (command) => {
      const { game, log, events, activeCharacter } = get();
      const { ownership, revision } = game.session;
      const playerId = playerIdOf(ownerOf(ownership, activeCharacter));
      let result;
      try {
        result = executeDiagnosticCommand(game, command, { playerId, expectedRevision: revision });
      } catch (error) {
        return fail(error);
      }
      if (!result.ok) {
        set({ problem: { kind: 'refused', refusal: result } });
        return false;
      }
      const next = result.game;
      const first = (events[0]?.number ?? 0) + 1;
      const logged = result.events.map((event, index) => ({
        number: first + index,
        revision: next.session.revision,
        event,
      }));
      const move = result.events.find((event) => event.type === 'character-moved');
      const mover = CHARACTER_IDS.find((id) => id === move?.characterId);
      set({
        game: next,
        log: [...log, { playerId, command }],
        events: [...logged.reverse(), ...events].slice(0, EVENT_LIMIT),
        problem: null,
        isEndOfTurnOffered: false,
        ...(move && mover && { lastMove: { characterId: mover, path: move.path } }),
      });
      // The panels and controls follow the turn when it passes on.
      const participant = participantOf(next);
      if (participant && participant !== participantOf(game)) get().activateCharacter(participant);
      return true;
    },
    startGame: (changes = {}) => {
      const { game } = get();
      try {
        const next = createDiagnosticGame({
          ...game.setup,
          ownership: game.session.ownership,
          sightRadius: game.sightRadius,
          ...changes,
        });
        set({ game: next, log: [], events: [], problem: null, ...NOTHING_POINTED_AT });
        return true;
      } catch (error) {
        return fail(error);
      }
    },
    save: () => saveGame(get().game, get().log),
    load: (text) => {
      try {
        const { game, log } = loadGame(text);
        set({
          game,
          log,
          events: [],
          problem: null,
          ...NOTHING_POINTED_AT,
          activeCharacter: participantOf(game) ?? get().activeCharacter,
        });
        return true;
      } catch (error) {
        return fail(error);
      }
    },

    chooseFixture: ({ id }) => {
      get().startGame({ fixtureId: id });
    },
    resetBoard: () => {
      get().startGame();
    },
    resetExploration: () => {
      get().dispatch({ type: 'debug-reset-exploration' });
    },
    setSightRadius: (radius) => {
      get().dispatch({ type: 'debug-set-sight-radius', radius });
    },
    changeTile: (update) => {
      get().dispatch({ type: 'debug-change-tile', update });
    },

    setPlayerCount: (count) => {
      // The active character may have a new owner, who has not chosen this destination.
      if (get().dispatch({ type: 'assign-characters', ownership: dealCharacters(count) })) {
        set({ selected: null });
      }
    },
    assignCharacter: (id, player) => {
      const ownership = assignCharacter(get().game.session.ownership, id, player);
      if (get().dispatch({ type: 'assign-characters', ownership })) set({ selected: null });
    },
    activateCharacter: (id) => {
      if (id === get().activeCharacter) return;
      set(({ game, cursor }) => ({
        activeCharacter: id,
        selected: null,
        isEndOfTurnOffered: false,
        cursor: cursor && (game.session.positions[id] ?? null),
      }));
    },
    activateNextCharacter: () => {
      const { game, activeCharacter } = get();
      get().activateCharacter(nextCharacter(game.session.ownership, activeCharacter));
    },

    advanceTurn: () => {
      get().dispatch(turnStep(get().game.session, get().activeCharacter).command);
    },
    confirmMove: () => {
      const { selected, activeCharacter, dispatch } = get();
      if (!selected) return;
      const command = {
        type: 'move-character',
        characterId: activeCharacter,
        destination: selected,
      } as const;
      // Without a destination, confirming again does nothing.
      if (dispatch(command)) set({ selected: null });
    },
    confirm: () => {
      const { game, activeCharacter, cursor, selected, isEndOfTurnOffered } = get();
      const { step, isDue } = turnStep(game.session, activeCharacter);
      if (isEndOfTurnOffered || (isDue && step !== 'end-turn')) {
        get().advanceTurn();
        return;
      }
      if (!cursor) return;
      if (!isSameHex(cursor, selected)) {
        get().select(cursor);
        return;
      }
      if (!isSameHex(cursor, game.session.positions[activeCharacter] ?? null)) {
        get().confirmMove();
        return;
      }
      const command = actionHere(game, activeCharacter);
      if (command) get().dispatch(command);
    },
    cancel: () => {
      const { game, activeCharacter, selected, isEndOfTurnOffered } = get();
      const { step, isDue } = turnStep(game.session, activeCharacter);
      set({
        selected: null,
        problem: null,
        isEndOfTurnOffered: !selected && !isEndOfTurnOffered && isDue && step === 'end-turn',
      });
    },

    setDiceSpec: (changes) => {
      set(({ diceSpec }) => ({ diceSpec: { ...diceSpec, ...changes } }));
    },
    resetDice: (seed) => {
      set({ dice: startDice(seed) });
    },
    roll: () => {
      set(({ dice, diceSpec }) => ({ dice: roll(dice, diceSpec) }));
    },

    setDirectionMode: (directionMode) => {
      set({ directionMode });
    },
    hover: (hovered) => {
      // The pointer reports every movement within a tile.
      if (!isSameHex(get().hovered, hovered)) set({ hovered });
    },
    select: (selected) => {
      // The cursor continues from there.
      set({ selected, isEndOfTurnOffered: false, ...(selected && { cursor: selected }) });
    },
    moveCursor: (cursor) => {
      set({ cursor, isEndOfTurnOffered: false });
    },
    updateView: (changes) => {
      set(({ view }) => ({ view: { ...view, ...changes } }));
    },
    setModelStatus: (modelStatus) => {
      set({ modelStatus });
    },
    setSample: (sample) => {
      set({ sample });
    },
  };
});
