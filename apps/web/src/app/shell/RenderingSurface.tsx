import { Suspense, useState, type ReactNode } from 'react';

import { ErrorBoundary } from '../../components/ErrorBoundary.tsx';
import { RenderingUnavailable } from '../../components/RenderingUnavailable.tsx';
import { isWebGL2Available } from '../../lib/webgl.ts';

/**
 * Holds a lazily loaded scene, or explains why it cannot be rendered. The scene brings its
 * canvas by using `SceneCanvas`.
 */
export function RenderingSurface({ children }: { children: ReactNode }) {
  const [isSupported] = useState(isWebGL2Available);
  if (!isSupported) {
    return <RenderingUnavailable reason="this browser does not provide WebGL 2." />;
  }
  return (
    <ErrorBoundary fallback={<RenderingUnavailable reason="the scene failed to start." />}>
      <Suspense fallback={null}>{children}</Suspense>
    </ErrorBoundary>
  );
}
