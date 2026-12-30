import { useEffect, useMemo } from 'react';
import { Color, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';

import { useGraphicsSettings } from '../../../hooks/use-display.ts';
import { useBoard } from '../components/board-context.ts';
import { Instances } from '../terrain/Instances.tsx';
import { placePrisms } from '../terrain/tile-instances.ts';
import type { BoardEffects } from './board-effects.ts';
import { explorationAreaOf } from './exploration-field.ts';

export interface FogStyle {
  readonly light: string;
  readonly shade: string;
}

interface Props {
  effects: BoardEffects;
  style: FogStyle;
  /** Towards the sun, as the lights of the scene have it. */
  sun: readonly [number, number, number];
}

/** Distance between the points of the cloud cover, for a tile of radius 1. */
const SPACING = 0.13;
/** Above the mounds of the ground, so that mist can lie over the edge of known tiles. */
const REST = 0.045;

/**
 * Clouds over unknown tiles. One sheet covers the board and rises where the exploration says
 * `unknown`, so it opens and closes by itself. The tiles below it are equal blank slabs: what
 * they really are is not drawn at all.
 *
 * With low graphics quality only the slabs remain, which conceal just as much.
 */
export function FogOfWar({ effects, style, sun }: Props) {
  const { model } = useBoard();
  const { quality } = useGraphicsSettings();
  const isUnexplored = model.tiles.some(({ status }) => status !== 'visible');
  return (
    <>
      <UnknownSlabs style={style} />
      {/* Remains a while with nothing to cover, so that the last clouds can leave. */}
      {quality !== 'low' && (
        <CloudCover effects={effects} style={style} sun={sun} isUnexplored={isUnexplored} />
      )}
    </>
  );
}

function UnknownSlabs({ style }: { style: FogStyle }) {
  const { model, resources } = useBoard();
  const unknown = useMemo(() => model.tiles.filter(({ status }) => status === 'unknown'), [model]);
  const placements = useMemo(() => placePrisms(unknown, model), [unknown, model]);
  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color(style.light).lerp(new Color(style.shade), 0.5),
        roughness: 1,
      }),
    [style],
  );
  useEffect(
    () => () => {
      material.dispose();
    },
    [material],
  );
  return (
    <Instances
      geometry={resources.geometries.prism}
      material={material}
      placements={placements}
      tiles={unknown}
    />
  );
}

function CloudCover({ effects, style, sun, isUnexplored }: Props & { isUnexplored: boolean }) {
  const { model } = useBoard();
  const { tileRadius } = model.layout;
  // Of the shown board. The effects may still have the last one while this renders.
  const { minX, minZ, width, depth } = explorationAreaOf(model);
  const geometry = useMemo(() => {
    const spacing = SPACING * tileRadius;
    return new PlaneGeometry(width, depth, Math.ceil(width / spacing), Math.ceil(depth / spacing))
      .rotateX(-Math.PI / 2)
      .translate(minX + width / 2, 0, minZ + depth / 2);
  }, [tileRadius, minX, minZ, width, depth]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          explorationMap: effects.uniforms.explorationMap,
          explorationArea: effects.uniforms.explorationArea,
          lightColor: { value: new Color(style.light) },
          shadeColor: { value: new Color(style.shade) },
          sunDirection: { value: new Vector3(...sun).normalize() },
          seconds: effects.uniforms.seconds,
          tileRadius: { value: tileRadius },
          rest: { value: REST * tileRadius },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
      }),
    [effects, style, sun, tileRadius],
  );
  useEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry],
  );
  useEffect(
    () => () => {
      material.dispose();
    },
    [material],
  );
  if (!isUnexplored) return null;
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}

const VERTEX = /* glsl */ `
  uniform sampler2D explorationMap;
  uniform vec4 explorationArea;
  uniform float seconds;
  uniform float tileRadius;
  uniform float rest;
  varying float vUnknown;
  varying float vHeight;
  varying vec3 vCloudNormal;

  vec2 scatter(vec2 cell) {
    return fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
  }

  // Round puffs: the height of the nearest of many domes that wander slowly.
  float puffs(vec2 place) {
    vec2 cell = floor(place);
    vec2 inside = fract(place);
    float height = 0.0;
    for (int row = -1; row <= 1; row += 1) {
      for (int column = -1; column <= 1; column += 1) {
        vec2 neighbour = vec2(float(column), float(row));
        vec2 random = scatter(cell + neighbour);
        vec2 centre = neighbour + 0.5 + 0.34 * sin(seconds * 0.22 + 6.2831 * random);
        vec2 offset = centre - inside;
        float size = 0.62 + 0.38 * random.x;
        height = max(height, size * (1.0 - dot(offset, offset) / (size * size * 1.15)));
      }
    }
    return max(height, 0.0);
  }

  float unknownAt(vec2 place) {
    return texture2D(explorationMap, (place - explorationArea.xy) * explorationArea.zw).r;
  }

  float cloudHeight(vec2 place) {
    vec2 scaled = place / tileRadius;
    float shape = 0.3 * puffs(scaled * 0.95) + 0.13 * puffs(scaled * 2.1 + 7.3);
    return tileRadius * shape * smoothstep(0.3, 1.0, unknownAt(place));
  }

  void main() {
    vec2 place = position.xz;
    float height = cloudHeight(place);
    float step = 0.07 * tileRadius;
    vCloudNormal = normalize(vec3(
      height - cloudHeight(place + vec2(step, 0.0)),
      step,
      height - cloudHeight(place + vec2(0.0, step))
    ));
    vUnknown = unknownAt(place);
    vHeight = height / tileRadius;
    vec3 lifted = vec3(position.x, rest + height, position.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(lifted, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 lightColor;
  uniform vec3 shadeColor;
  uniform vec3 sunDirection;
  varying float vUnknown;
  varying float vHeight;
  varying vec3 vCloudNormal;

  void main() {
    float opacity = smoothstep(0.12, 0.7, vUnknown);
    if (opacity < 0.01) discard;
    float lit = dot(normalize(vCloudNormal), sunDirection) * 0.5 + 0.5;
    float light = smoothstep(0.55, 1.0, lit) * 0.65 + smoothstep(0.08, 0.42, vHeight) * 0.4;
    gl_FragColor = vec4(mix(shadeColor, lightColor, clamp(light, 0.0, 1.0)), opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
