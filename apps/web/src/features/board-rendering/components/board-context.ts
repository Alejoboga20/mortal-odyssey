import { createContext, use } from 'react';

import type { BoardModel } from '../adapters/board-model.ts';
import type { BoardResources } from '../terrain/resources.ts';

export interface BoardContextValue {
  readonly model: BoardModel;
  readonly resources: BoardResources;
}

export const BoardContext = createContext<BoardContextValue | null>(null);

/** The board around this component. For overlays and decorations. */
export function useBoard(): BoardContextValue {
  const board = use(BoardContext);
  if (!board) throw new Error('Board overlays and decorations belong inside <HexBoard>');
  return board;
}
