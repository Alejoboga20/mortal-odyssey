import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useBoardSandboxStore } from './board-sandbox-store.ts';

const BoardSandboxScene = lazy(() => import('./BoardSandboxScene.tsx'));

/** Between the panels rather than behind them, so that a framed board is never covered. */
export default function BoardSandboxSurface() {
  const arePanelsOpen = useBoardSandboxStore((state) => state.view.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 ${arePanelsOpen ? 'inset-x-80' : 'inset-x-0'}`}>
      <RenderingSurface>
        <BoardSandboxScene />
      </RenderingSurface>
    </div>
  );
}
