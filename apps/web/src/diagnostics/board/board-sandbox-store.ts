import type { HexCoordinate, HexTileUpdate } from '@mortal-odyssey/game-core';
import { create } from 'zustand';

import { isSameHex } from '../../features/board-rendering/index.ts';
import type { LocalPlayerSlot } from '../../input/index.ts';
import { DEFAULT_FIXTURE, type BoardFixture } from './fixtures.ts';
import {
  assignCharacter,
  createParty,
  nextCharacter,
  type CharacterId,
  type Party,
  type PlayerCount,
} from './party.ts';
import {
  budgetFromRoll,
  DEFAULT_SEED,
  roll,
  startDice,
  type DiceSession,
  type SandboxDiceSpec,
} from './sandbox-dice.ts';
import {
  changeTile,
  createSimulation,
  moveCharacter,
  resetExploration,
  setBudget,
  setSightRadius,
  type Simulation,
} from './simulation.ts';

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

/** What there is: see docs/INTERACTIVE_BOARD_SANDBOX.md#state. */
interface LogicalState {
  fixture: BoardFixture;
  simulation: Simulation;
  party: Party;
  /** Chosen by hand. Not a turn. */
  activeCharacter: CharacterId;
  /** The destination, and the tile that the panel describes. */
  selected: HexCoordinate | null;
  dice: DiceSession;
}

/** How it is shown and operated. Losing it would lose nothing of the above. */
interface PresentationState {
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
  chooseFixture: (fixture: BoardFixture) => void;
  /** Tiles, positions, budgets and exploration. Players and dice stay. */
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

  /** Of the active character. */
  setBudget: (budget: number) => void;
  resetBudget: () => void;
  /** Moves the active character to the selected tile, if that is possible. */
  confirmMove: () => void;

  setDiceSpec: (changes: Partial<SandboxDiceSpec>) => void;
  /** @throws RangeError when game-core does not accept the seed. */
  resetDice: (seed: string) => void;
  roll: () => void;
  /** Rolls the same dice, and makes the total the active character's budget. */
  rollBudget: () => void;

  setDirectionMode: (mode: DirectionMode) => void;
  hover: (coordinate: HexCoordinate | null) => void;
  select: (coordinate: HexCoordinate | null) => void;
  moveCursor: (coordinate: HexCoordinate) => void;
  updateView: (changes: Partial<SandboxView>) => void;
  setModelStatus: (status: string) => void;
  setSample: (sample: SceneSample | null) => void;
}

export type BoardSandboxState = LogicalState & PresentationState & SandboxActions;

/** The player whose device moves the active character, the cursor and the camera. */
export const activeSlot = ({
  party,
  activeCharacter,
}: Pick<BoardSandboxState, 'party' | 'activeCharacter'>): LocalPlayerSlot =>
  party.owners[activeCharacter];

/** Coordinates of a board that was replaced mean nothing on the next one. */
const NOTHING_POINTED_AT = { hovered: null, selected: null, cursor: null, lastMove: null };

/**
 * Coordinates the systems of the Board Sandbox. Shared by the panels (DOM), the scene (WebGL) and
 * the controls. In memory only, and independent of what is mounted, so full screen, graphics settings
 * and other pages do not affect it.
 */
export const useBoardSandboxStore = create<BoardSandboxState>()((set, get) => {
  const simulate = (change: (simulation: Simulation) => Simulation) => {
    set(({ simulation }) => ({ simulation: change(simulation) }));
  };
  return {
    fixture: DEFAULT_FIXTURE,
    simulation: createSimulation(DEFAULT_FIXTURE),
    party: createParty(1),
    activeCharacter: 'character-1',
    selected: null,
    dice: startDice(DEFAULT_SEED),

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

    chooseFixture: (fixture) => {
      const { sightRadius } = get().simulation;
      set({ fixture, simulation: createSimulation(fixture, sightRadius), ...NOTHING_POINTED_AT });
    },
    resetBoard: () => {
      get().chooseFixture(get().fixture);
    },
    resetExploration: () => {
      simulate(resetExploration);
    },
    setSightRadius: (radius) => {
      simulate((simulation) => setSightRadius(simulation, radius));
    },
    changeTile: (update) => {
      simulate((simulation) => changeTile(simulation, update));
    },

    setPlayerCount: (count) => {
      // The active character may have a new owner, who has not chosen this destination.
      set({ party: createParty(count), selected: null });
    },
    assignCharacter: (id, player) => {
      set(({ party }) => ({ party: assignCharacter(party, id, player), selected: null }));
    },
    activateCharacter: (id) => {
      if (id === get().activeCharacter) return;
      set(({ simulation, cursor }) => ({
        activeCharacter: id,
        selected: null,
        cursor: cursor && simulation.characters[id].position,
      }));
    },
    activateNextCharacter: () => {
      const { party, activeCharacter } = get();
      get().activateCharacter(nextCharacter(party, activeCharacter));
    },

    setBudget: (budget) => {
      simulate((simulation) => setBudget(simulation, get().activeCharacter, budget));
    },
    resetBudget: () => {
      const { simulation, activeCharacter } = get();
      get().setBudget(simulation.characters[activeCharacter].budget);
    },
    confirmMove: () => {
      const { simulation, activeCharacter, selected } = get();
      const moved = selected && moveCharacter(simulation, activeCharacter, selected);
      if (!moved) return;
      set({
        simulation: moved.simulation,
        lastMove: { characterId: activeCharacter, path: moved.path },
        // Without a destination, confirming again does nothing.
        selected: null,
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
    rollBudget: () => {
      const dice = roll(get().dice, get().diceSpec, true);
      set({ dice });
      const [latest] = dice.history;
      if (latest) get().setBudget(budgetFromRoll(latest.result));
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
      set(selected ? { selected, cursor: selected } : { selected });
    },
    moveCursor: (cursor) => {
      set({ cursor });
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
