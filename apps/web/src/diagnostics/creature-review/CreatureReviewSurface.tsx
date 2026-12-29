import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useCreatureReviewStore } from './creature-review-store.ts';

const CreatureReviewScene = lazy(() => import('./CreatureReviewScene.tsx'));

/** Beside the panel rather than behind it. */
export default function CreatureReviewSurface() {
  const arePanelsOpen = useCreatureReviewStore((state) => state.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 right-0 ${arePanelsOpen ? 'left-80' : 'left-0'}`}>
      <RenderingSurface>
        <CreatureReviewScene />
      </RenderingSurface>
    </div>
  );
}
