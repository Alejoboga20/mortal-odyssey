import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useTempleReviewStore } from './temple-review-store.ts';

const TempleReviewScene = lazy(() => import('./TempleReviewScene.tsx'));

/** Beside the panel rather than behind it. */
export default function TempleReviewSurface() {
  const arePanelsOpen = useTempleReviewStore((state) => state.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 right-0 ${arePanelsOpen ? 'left-80' : 'left-0'}`}>
      <RenderingSurface>
        <TempleReviewScene />
      </RenderingSurface>
    </div>
  );
}
