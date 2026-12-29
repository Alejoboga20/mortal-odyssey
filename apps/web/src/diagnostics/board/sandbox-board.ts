import {
  activeTurn,
  boundaryTiles,
  currentBoard,
  findReachableTiles,
  hexKey,
  knownBoard,
  planMovement,
  toExploredHexBoardView,
  toHexBoardView,
  type ExplorationState,
  type GameSession,
  type HexBoard,
  type HexCoordinate,
  type HexKey,
  type HexTileView,
  type MovementPlan,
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
  { board, exploration }: { readonly board: HexBoard; readonly exploration: ExplorationState },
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

const useSession = () => useBoardSandboxStore((state) => state.game.session);

/** The board of the session, prepared for drawing. */
export function useSandboxBoard(): BoardModel {
  const session = useSession();
  const isWhole = useBoardSandboxStore((state) => state.view.wholeBoard);
  // Stays the same object while nothing changes the tiles.
  const board = useMemo(() => currentBoard(session), [session]);
  const { exploration } = session;
  return useMemo(
    () => projectBoard({ board, exploration }, isWhole),
    [board, exploration, isWhole],
  );
}

/** The points of a character for this turn. Null when it is not their turn or it has not started. */
export function budgetsOf({ turns }: GameSession, id: CharacterId) {
  const turn = turns.context === 'exploration' ? activeTurn(turns) : null;
  return turn?.participantId === id ? turn.budgets : null;
}

export function positionOf({ positions }: GameSession, id: CharacterId): HexCoordinate {
  const position = positions[id];
  if (!position) throw new RangeError(`${id} is not on the board`);
  return position;
}

/** Where the active character can go, and the way to the selected tile. All from game-core. */
export function useMovement() {
  const session = useSession();
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const selected = useBoardSandboxStore((state) => state.selected);
  const position = positionOf(session, id);
  const remaining = budgetsOf(session, id)?.movement.remaining ?? 0;
  const known = useMemo(() => knownBoard(session), [session]);
  const reachable = useMemo(
    () => findReachableTiles(known, position, remaining),
    [known, position, remaining],
  );
  const { plan, pathCosts } = useMemo(() => {
    const planned = selected && planMovement(session, id, selected, known);
    return { plan: planned, pathCosts: costsAlong(known, planned) };
  }, [session, known, id, selected]);
  return { known, reachable, plan, pathCosts, remaining };
}

/** The lowest cost to every tile of a path, by `hexKey`. */
export function costsAlong(
  known: HexBoard,
  plan: MovementPlan | null,
): ReadonlyMap<HexKey, number> {
  const [start] = plan?.found ? plan.path : [];
  if (!plan?.found || !start) return new Map();
  const onPath = new Set(plan.path.map(hexKey));
  return new Map(
    findReachableTiles(known, start, plan.cost).flatMap(({ coordinate, cost }) => {
      const key = hexKey(coordinate);
      return onPath.has(key) ? [[key, cost] as const] : [];
    }),
  );
}

/** Known tiles that the active character could not reach with any budget. */
export function unreachableTiles(session: GameSession, id: CharacterId): HexCoordinate[] {
  const known = knownBoard(session);
  const connected = new Set(
    findReachableTiles(known, positionOf(session, id), Infinity).map(({ coordinate }) =>
      hexKey(coordinate),
    ),
  );
  return [...known.tiles].flatMap(([key, tile]) => (connected.has(key) ? [] : [tile.coordinate]));
}

export const boundaryOf = ({ board }: GameSession): HexCoordinate[] =>
  boundaryTiles(board).map(({ coordinate }) => coordinate);

function activePosition(): HexCoordinate {
  const { game, activeCharacter } = useBoardSandboxStore.getState();
  return positionOf(game.session, activeCharacter);
}

export function focusActiveCharacter(model: BoardModel): void {
  focusTile({ model, camera: sandboxCamera }, activePosition());
}

/** After an action that may have moved the active character or passed the turn on. */
export function followActiveCharacter(model: BoardModel): void {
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
