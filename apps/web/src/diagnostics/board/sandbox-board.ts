import { useMemo } from 'react';

import {
  BoardCameraRig,
  createBoardModel,
  type BoardModel,
} from '../../features/board-rendering/index.ts';
import { useBoardSandboxStore } from './board-sandbox-store.ts';

/** Shared by the scene, which shows it, and by the controls and buttons, which move it. */
export const sandboxCamera = new BoardCameraRig();

/** The chosen fixture, prepared for drawing. */
export function useSandboxBoard(): BoardModel {
  const { board, exploration } = useBoardSandboxStore((state) => state.fixture);
  const isExplorationShown = useBoardSandboxStore((state) => state.view.exploration);
  return useMemo(
    () => createBoardModel(board, { exploration: isExplorationShown ? exploration : undefined }),
    [board, exploration, isExplorationShown],
  );
}
