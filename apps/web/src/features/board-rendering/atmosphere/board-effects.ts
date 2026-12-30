import {
  Color,
  CustomBlending,
  DataTexture,
  LinearFilter,
  OneFactor,
  Vector3,
  Vector4,
  ZeroFactor,
  type Camera,
  type IUniform,
  type Material,
} from 'three';

import type { BoardModel } from '../adapters/board-model.ts';
import { MAX_FOCUSES, OcclusionFocus } from '../occlusion/occlusion-focus.ts';
import { ExplorationField } from './exploration-field.ts';

/** After a stall, such as a hidden tab, transitions must not jump. */
const MAX_FRAME_SECONDS = 0.1;

export interface EffectOptions {
  /** Fades where it stands between the camera and a focus. For scenery, not for the ground. */
  readonly isOccluder?: boolean;
}

/**
 * What the materials of a board share: how far it is explored, and what must stay in view. Every
 * material reads the same uniforms, so a change costs no new material and no new draw call.
 *
 * Belongs to one scene. `dispose` frees its texture; materials belong to their models.
 */
export class BoardEffects {
  readonly focus = new OcclusionFocus();
  /** Of the shown board, to notice another one. */
  #extent: string;
  #field: ExplorationField;
  #texture: DataTexture;
  readonly uniforms: {
    readonly explorationMap: IUniform<DataTexture>;
    /** Smallest X and Z, and one divided by the size. */
    readonly explorationArea: IUniform<Vector4>;
    readonly mistColor: IUniform<Color>;
    /** For clouds that drift. */
    readonly seconds: IUniform<number>;
    readonly towardsCamera: IUniform<Vector3>;
    /** Feet and height, then radius and strength. */
    readonly focusPlaces: IUniform<Vector4[]>;
    readonly focusShapes: IUniform<Vector4[]>;
  };

  /** `isStill` keeps clouds in place, for people who prefer less motion. */
  constructor(
    model: BoardModel,
    readonly isStill = false,
  ) {
    this.#extent = extentOf(model);
    this.#field = new ExplorationField(model);
    this.#texture = createTexture(this.#field);
    const { minX, minZ, width, depth } = this.#field.area;
    this.uniforms = {
      explorationMap: { value: this.#texture },
      explorationArea: { value: new Vector4(minX, minZ, 1 / width, 1 / depth) },
      mistColor: { value: new Color('#d5dcdc') },
      seconds: { value: 0 },
      towardsCamera: { value: new Vector3(0, 1, 0) },
      focusPlaces: { value: Array.from({ length: MAX_FOCUSES }, () => new Vector4()) },
      focusShapes: { value: Array.from({ length: MAX_FOCUSES }, () => new Vector4()) },
    };
  }

  /** The same board explored differently, which changes gradually, or another board, at once. */
  show(model: BoardModel): void {
    const extent = extentOf(model);
    if (extent === this.#extent) {
      this.#field.show(model);
      return;
    }
    this.#extent = extent;
    this.#field = new ExplorationField(model);
    this.#texture.dispose();
    this.#texture = createTexture(this.#field);
    // Compiled materials keep the uniforms they started with, so only their values may change.
    const { minX, minZ, width, depth } = this.#field.area;
    this.uniforms.explorationMap.value = this.#texture;
    this.uniforms.explorationArea.value.set(minX, minZ, 1 / width, 1 / depth);
  }

  /** Once per picture, before it is drawn. */
  advance(seconds: number, camera: Camera): void {
    const step = Math.min(seconds, MAX_FRAME_SECONDS);
    if (this.#field.advance(step)) this.#texture.needsUpdate = true;
    this.focus.advance(step);
    if (!this.isStill) this.uniforms.seconds.value += step;
    const { towardsCamera, focusPlaces, focusShapes } = this.uniforms;
    towardsCamera.value.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const { active } = this.focus;
    for (const [index, place] of focusPlaces.value.entries()) {
      const target = active[index];
      const shape = focusShapes.value[index];
      if (!target) {
        shape?.set(0, 0, 0, 0);
        continue;
      }
      const { x, y, z } = target.position;
      place.set(x, y, z, target.height);
      shape?.set(target.radius, target.strength, 0, 0);
    }
  }

  /** Makes a material follow the effects. Its colors, and everything else about it, stay as they are. */
  applyTo(material: Material, { isOccluder = false }: EffectOptions = {}): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vBoardPosition;`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${BOARD_POSITION}`);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${DECLARATIONS}${isOccluder ? OCCLUSION : ''}`,
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>\n${VEIL}${isOccluder ? FADE : ''}`,
        );
    };
    material.customProgramCacheKey = () => `board-effects ${isOccluder ? 'occluder' : 'ground'}`;
    if (isOccluder) {
      /*
       * Faded parts cover a share of the samples of each pixel. Nothing has to be sorted, depth stays
       * right, and two crowns behind each other fade as one. Blending only keeps the canvas opaque.
       */
      material.alphaToCoverage = true;
      material.blending = CustomBlending;
      material.blendSrc = OneFactor;
      material.blendDst = ZeroFactor;
      material.blendSrcAlpha = ZeroFactor;
      material.blendDstAlpha = OneFactor;
    }
    material.needsUpdate = true;
  }

  dispose(): void {
    this.#texture.dispose();
  }
}

const extentOf = ({ bounds }: BoardModel) =>
  [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, bounds.radius].join();

function createTexture({ pixels, size }: ExplorationField): DataTexture {
  const texture = new DataTexture(pixels, size.columns, size.rows);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const BOARD_POSITION = /* glsl */ `
  vec4 boardPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    boardPosition = instanceMatrix * boardPosition;
  #endif
  vBoardPosition = (modelMatrix * boardPosition).xyz;
`;

const DECLARATIONS = /* glsl */ `
  varying vec3 vBoardPosition;
  uniform sampler2D explorationMap;
  uniform vec4 explorationArea;
  uniform vec3 mistColor;
`;

/** Remembered places are pale and dim, and mist from the unknown drifts over the ground beside it. */
const VEIL = /* glsl */ `
  vec2 explored = texture2D(
    explorationMap,
    (vBoardPosition.xz - explorationArea.xy) * explorationArea.zw
  ).rg;
  float lightness = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 remembered = mix(gl_FragColor.rgb, vec3(lightness) * vec3(0.96, 1.0, 1.03), 0.46);
  remembered = mix(remembered * 0.7, mistColor, 0.1);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, remembered, explored.g);
  float mist = smoothstep(0.06, 0.8, explored.r) * (1.0 - smoothstep(0.0, 0.7, vBoardPosition.y));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mistColor, mist * 0.75);
`;

/**
 * How much a point covers a focus: an upright capsule around it, seen from the camera. Everything in
 * front of the capsule fades, and nothing beside or behind it.
 */
const OCCLUSION = /* glsl */ `
  uniform vec3 towardsCamera;
  uniform vec4 focusPlaces[${MAX_FOCUSES}];
  uniform vec4 focusShapes[${MAX_FOCUSES}];

  float coveredFocus() {
    float covered = 0.0;
    vec3 onScreen = vec3(0.0, 1.0, 0.0) - towardsCamera * towardsCamera.y;
    for (int index = 0; index < ${MAX_FOCUSES}; index += 1) {
      float strength = focusShapes[index].y;
      if (strength <= 0.0) continue;
      vec3 offset = vBoardPosition - focusPlaces[index].xyz;
      float ahead = dot(offset, towardsCamera);
      vec3 across = offset - towardsCamera * ahead;
      vec3 axis = onScreen * focusPlaces[index].w;
      float along = clamp(dot(across, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
      float distanceToAxis = length(across - axis * along);
      float radius = focusShapes[index].x;
      float inFront = ahead - along * focusPlaces[index].w * towardsCamera.y;
      covered = max(
        covered,
        strength * (1.0 - smoothstep(radius * 0.7, radius * 1.15, distanceToAxis))
          * smoothstep(0.08, 0.3, inFront)
      );
    }
    return covered;
  }
`;

const FADE = /* glsl */ `
  gl_FragColor.a = 1.0 - coveredFocus();
`;
