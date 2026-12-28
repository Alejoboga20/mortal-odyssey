import { lazy } from 'react';

import { RenderingSurface } from '../../app/shell/RenderingSurface.tsx';
import { useArtReviewStore } from './art-review-store.ts';

const ArtReviewScene = lazy(() => import('./ArtReviewScene.tsx'));

/** Beside the panel rather than behind it. */
export default function ArtReviewSurface() {
  const arePanelsOpen = useArtReviewStore((state) => state.arePanelsOpen);
  return (
    <div className={`absolute inset-y-0 right-0 ${arePanelsOpen ? 'left-80' : 'left-0'}`}>
      <RenderingSurface>
        <ArtReviewScene />
      </RenderingSurface>
    </div>
  );
}
