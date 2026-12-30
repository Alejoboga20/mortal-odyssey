import { useEffect, useMemo } from 'react';
import { BufferGeometry, Color, Float32BufferAttribute, ShaderMaterial } from 'three';

import { ATMOSPHERES, DEFAULT_ATMOSPHERE, type AtmosphereId } from './atmospheres.ts';

/**
 * What is behind a board: a quiet gradient with some light around the middle, fixed to the screen. Costs
 * one triangle. Provisional until the presentation of the game is designed.
 */
export function Backdrop({ atmosphere = DEFAULT_ATMOSPHERE }: { atmosphere?: AtmosphereId }) {
  const { geometry, material } = useMemo(() => {
    // One triangle that covers the whole screen, in clip space.
    const covering = new BufferGeometry();
    covering.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    const { top, bottom, glow } = ATMOSPHERES[atmosphere].backdrop;
    return {
      geometry: covering,
      material: new ShaderMaterial({
        uniforms: {
          topColor: { value: new Color(top) },
          bottomColor: { value: new Color(bottom) },
          glowColor: { value: new Color(glow) },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    };
  }, [atmosphere]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-100} />;
}

const VERTEX = /* glsl */ `
  varying vec2 vScreen;
  void main() {
    vScreen = position.xy;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vScreen;
  uniform vec3 topColor;
  uniform vec3 bottomColor;
  uniform vec3 glowColor;
  void main() {
    vec3 color = mix(bottomColor, topColor, smoothstep(-1.0, 1.0, vScreen.y));
    float glow = 1.0 - smoothstep(0.0, 1.35, length(vScreen * vec2(0.85, 1.0) - vec2(0.0, 0.1)));
    color = mix(color, glowColor, glow * 0.85);
    // Noise below one step of the screen's colors, or such soft gradients show bands.
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (noise - 0.5) / 255.0;
  }
`;
