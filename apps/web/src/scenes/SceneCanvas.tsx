import { Canvas, useThree, type CanvasProps } from '@react-three/fiber';
import { useEffect, useState, type ReactNode } from 'react';

import { RenderingUnavailable } from '../components/RenderingUnavailable.tsx';
import { displaySystem, renderPixelRatio, type Size } from '../display/index.ts';
import { useDisplayState, useGraphicsSettings } from '../hooks/use-display.ts';

interface Props {
  camera?: CanvasProps['camera'];
  children: ReactNode;
}

/**
 * The only place that creates a renderer. Fills its container and follows the graphics
 * settings, without starting over when they change.
 */
export function SceneCanvas({ camera, children }: Props) {
  const settings = useGraphicsSettings();
  const devicePixelRatio = useDisplayState((state) => state.devicePixelRatio);
  // The surface normally fills the window, so this is right until the canvas measures itself.
  const [size, setSize] = useState<Size>(() => displaySystem.store.getState().viewport);
  const [isContextLost, setIsContextLost] = useState(false);

  if (isContextLost) {
    return <RenderingUnavailable reason="the WebGL context was lost. Reload the page." />;
  }
  return (
    <Canvas
      // Lights decide whether they cast shadows: see `shadowsEnabled`.
      shadows="percentage"
      dpr={renderPixelRatio(settings, size, devicePixelRatio)}
      {...(camera && { camera })}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener(
          'webglcontextlost',
          () => {
            setIsContextLost(true);
          },
          { once: true },
        );
      }}
    >
      <ResolutionObserver onResize={setSize} />
      {children}
    </Canvas>
  );
}

function ResolutionObserver({ onResize }: { onResize: (size: Size) => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const pixelRatio = useThree((state) => state.viewport.dpr);

  useEffect(() => {
    onResize({ width, height });
  }, [onResize, width, height]);

  useEffect(() => {
    displaySystem.reportRenderResolution({ width: canvas.width, height: canvas.height });
  }, [canvas, width, height, pixelRatio]);

  useEffect(
    () => () => {
      displaySystem.reportRenderResolution(null);
    },
    [],
  );
  return null;
}
