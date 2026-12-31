import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useGameplayStore } from './gameplay-store.ts';

const GameplayScene = lazy(() => import('./GameplayScene.tsx'));

/** Between the panels rather than behind them. */
export default function GameplaySurface() {
  const arePanelsOpen = useGameplayStore((state) => state.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 ${arePanelsOpen ? 'inset-x-80' : 'inset-x-0'}`}>
      <RenderingSurface>
        <GameplayScene />
      </RenderingSurface>
    </div>
  );
}
