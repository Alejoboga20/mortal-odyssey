import {
  boundaryTiles,
  findReachableTiles,
  hexKey,
  toExploredHexBoardView,
  toHexBoardView,
  type HexCoordinate,
  type HexTileView,
} from '@mortal-odyssey/game-core';
import { useMemo } from 'react';

import {
  BoardCameraRig,
  createBoardModel,
  findTile,
  type BoardModel,
} from '../../features/board-rendering/index.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS, type InputState } from '../../input/index.ts';
import { focusTile } from './board-controls.ts';
import { activeSlot, useBoardSandboxStore } from './board-sandbox-store.ts';
import type { CharacterId } from './party.ts';
import { costsAlong, knownBoard, planMovement, type Simulation } from './simulation.ts';

/** Shared by the scene, which shows it, and by the controls and buttons, which move it. */
export const sandboxCamera = new BoardCameraRig();

/** Stands in for a tile that the party does not know. It says nothing except where it is. */
const CONCEALED: Omit<HexTileView, 'coordinate'> = {
  terrainId: 'unknown',
  elevation: 0,
  traversable: false,
  movementCost: 0,
};

/**
 * What the renderer gets. game-core leaves out unknown tiles, and the renderer draws them as fog, so
 * they come back here as coordinates without data. The outline and the extent of the board are
 * therefore not secret.
 *
 * @param isWhole Debug: everything, whatever is explored.
 */
export function projectBoard(
  { board, exploration }: Pick<Simulation, 'board' | 'exploration'>,
  isWhole: boolean,
): BoardModel {
  const whole = createBoardModel(toHexBoardView(board));
  if (isWhole) return whole;
  const { tiles } = toExploredHexBoardView(board, exploration);
  const known = new Set(tiles.map(({ coordinate }) => hexKey(coordinate)));
  const concealed = whole.tiles
    .filter(({ view }) => !known.has(hexKey(view.coordinate)))
    .map(({ view }) => ({ ...CONCEALED, coordinate: view.coordinate }));
  return createBoardModel(
    { tiles: [...tiles, ...concealed] },
    {
      exploration: tiles.map(({ coordinate, explorationStatus }) => ({
        coordinate,
        status: explorationStatus,
      })),
      bounds: whole.bounds,
    },
  );
}

/** The board of the simulation, prepared for drawing. */
export function useSandboxBoard(): BoardModel {
  const board = useBoardSandboxStore((state) => state.simulation.board);
  const exploration = useBoardSandboxStore((state) => state.simulation.exploration);
  const isWhole = useBoardSandboxStore((state) => state.view.wholeBoard);
  return useMemo(
    () => projectBoard({ board, exploration }, isWhole),
    [board, exploration, isWhole],
  );
}

/** Where the active character can go, and the way to the selected tile. All from game-core. */
export function useMovement() {
  const simulation = useBoardSandboxStore((state) => state.simulation);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const selected = useBoardSandboxStore((state) => state.selected);
  const { position, remaining } = simulation.characters[id];
  const known = useMemo(() => knownBoard(simulation), [simulation]);
  const reachable = useMemo(
    () => findReachableTiles(known, position, remaining),
    [known, position, remaining],
  );
  const { plan, pathCosts } = useMemo(() => {
    const planned = selected && planMovement(simulation, known, id, selected);
    return { plan: planned, pathCosts: costsAlong(known, planned) };
  }, [simulation, known, id, selected]);
  return { known, reachable, plan, pathCosts };
}

/** Known tiles that the active character could not reach with any budget. */
export function unreachableTiles(simulation: Simulation, id: CharacterId): HexCoordinate[] {
  const known = knownBoard(simulation);
  const connected = new Set(
    findReachableTiles(known, simulation.characters[id].position, Infinity).map(({ coordinate }) =>
      hexKey(coordinate),
    ),
  );
  return [...known.tiles].flatMap(([key, tile]) => (connected.has(key) ? [] : [tile.coordinate]));
}

export const boundaryOf = ({ board }: Simulation): HexCoordinate[] =>
  boundaryTiles(board).map(({ coordinate }) => coordinate);

function activePosition(): HexCoordinate {
  const { simulation, activeCharacter } = useBoardSandboxStore.getState();
  return simulation.characters[activeCharacter].position;
}

export function focusActiveCharacter(model: BoardModel): void {
  focusTile({ model, camera: sandboxCamera }, activePosition());
}

export function confirmMove(model: BoardModel): void {
  useBoardSandboxStore.getState().confirmMove();
  const tile = findTile(model, activePosition());
  if (tile) sandboxCamera.keepInView(tile.surface);
}

/** The player who joined with the keyboard and mouse, if anyone did. */
export function mouseSlot({ devices, assignments }: InputState) {
  const mouse = devices.find(({ kind }) => kind === 'keyboard-mouse');
  return LOCAL_PLAYER_SLOTS.find((slot) => mouse && assignments[slot]?.deviceId === mouse.id);
}

/**
 * A click on the board. It chooses the destination, so it counts as input of the player who has the
 * mouse and is ignored if the active character belongs to someone else. Without a player, the mouse
 * is the developer's and always works.
 */
export function selectWithMouse(coordinate: HexCoordinate | null): void {
  const state = useBoardSandboxStore.getState();
  const slot = mouseSlot(inputSystem.store.getState());
  if (slot === undefined || slot === activeSlot(state)) state.select(coordinate);
}
