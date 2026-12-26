import { lazy, Suspense, useState } from 'react';

import { isWebGL2Available } from '../../lib/webgl.ts';
import { ErrorBoundary } from '../ErrorBoundary.tsx';

const DiagnosticScene = lazy(() => import('../../scenes/diagnostics/DiagnosticScene.tsx'));

function Unavailable({ reason }: { reason: string }) {
  return (
    <p role="alert" className="p-4 text-sm">
      3D rendering is unavailable: {reason}
    </p>
  );
}

/** Shows the diagnostic scene, or explains why it cannot be rendered. */
export function ScenePanel() {
  const [isSupported] = useState(isWebGL2Available);
  const [isContextLost, setIsContextLost] = useState(false);

  if (!isSupported) return <Unavailable reason="this browser does not provide WebGL 2." />;
  if (isContextLost) return <Unavailable reason="the WebGL context was lost. Reload the page." />;

  return (
    <ErrorBoundary fallback={<Unavailable reason="the scene failed to start." />}>
      <Suspense fallback={<p className="p-4 text-sm">Loading scene…</p>}>
        <DiagnosticScene
          onContextLost={() => {
            setIsContextLost(true);
          }}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
