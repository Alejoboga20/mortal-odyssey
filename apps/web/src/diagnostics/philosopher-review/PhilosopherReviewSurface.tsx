import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';

const PhilosopherReviewScene = lazy(() => import('./PhilosopherReviewScene.tsx'));

/** Beside the panel rather than behind it. */
export default function PhilosopherReviewSurface() {
  return (
    <div className="absolute inset-y-0 right-0 left-80">
      <RenderingSurface>
        <PhilosopherReviewScene />
      </RenderingSurface>
    </div>
  );
}
