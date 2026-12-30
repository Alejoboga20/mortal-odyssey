import {
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  type BufferGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import type { BoardTheme, OverlayName, SurfaceStyle } from '../theme.ts';

/*
 * Geometry and materials that all tiles of one board share. Every shape is made for a tile of
 * radius 1 and scaled. `HexBoard` creates the set and disposes it when the board goes away.
 */

/** Corners at the north and south, like the tiles. */
const NORTH = Math.PI / 2;

/** Lays a shape drawn on X/Y on the ground, facing up, with its top to the north. */
const flat = (geometry: BufferGeometry) => geometry.rotateX(-Math.PI / 2);

const hexagon = (radius: number) => flat(new CircleGeometry(radius, 6, NORTH));
const hexagonRing = (inner: number, outer: number) =>
  flat(new RingGeometry(inner, outer, 6, 1, NORTH));

/** Gives each face its own normals, for hard edges. */
function faceted(geometry: BufferGeometry): BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry;
  result.computeVertexNormals();
  if (result !== geometry) geometry.dispose();
  return result;
}

function merged(parts: BufferGeometry[]): BufferGeometry {
  const result = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return result;
}

/** From y = 0 to 1, so that its height is its scale. */
export const createTilePrism = () => faceted(new CylinderGeometry(1, 1, 1, 6)).translate(0, 0.5, 0);

const TREES = [
  { x: -0.45, z: -0.3, height: 0.75 },
  { x: 0.5, z: -0.2, height: 0.6 },
  { x: 0.05, z: 0.52, height: 0.68 },
];
const PEAKS = [
  { x: 0, z: -0.08, radius: 0.55, height: 1.05 },
  { x: 0.38, z: 0.24, radius: 0.34, height: 0.55 },
  { x: -0.4, z: 0.22, radius: 0.32, height: 0.45 },
];

function createGeometries() {
  return {
    prism: createTilePrism(),
    treeTrunks: merged(
      TREES.map(({ x, z }) => new CylinderGeometry(0.05, 0.06, 0.2, 5).translate(x, 0.1, z)),
    ),
    treeCanopies: merged(
      TREES.map(({ x, z, height }) =>
        faceted(new ConeGeometry(0.22, height, 6)).translate(x, 0.15 + height / 2, z),
      ),
    ),
    peaks: merged(
      PEAKS.map(({ x, z, radius, height }) =>
        faceted(new ConeGeometry(radius, height, 5)).translate(x, height / 2, z),
      ),
    ),
    hexagon: hexagon(0.78),
    thinRing: hexagonRing(0.86, 0.94),
    thickRing: hexagonRing(0.76, 0.96),
    cross: merged(
      [Math.PI / 4, -Math.PI / 4].map((angle) => flat(new PlaneGeometry(0.16, 1.5).rotateZ(angle))),
    ),
    disc: flat(new CircleGeometry(0.3, 24)),
    diamond: flat(new CircleGeometry(0.24, 4)),
    /** Points down at the tile from above its decoration. */
    pointer: faceted(new ConeGeometry(0.2, 0.45, 4))
      .rotateX(Math.PI)
      .translate(0, 1.45, 0),
    /** A pin that stands on the tile. */
    pin: merged([
      new CylinderGeometry(0.035, 0.035, 0.9, 6).translate(0, 0.45, 0).toNonIndexed(),
      faceted(new ConeGeometry(0.2, 0.4, 3))
        .rotateZ(-Math.PI / 2)
        .translate(0.2, 0.8, 0),
    ]),
    box: new BoxGeometry(1, 1, 1),
  };
}

const surface = ({ color, roughness }: SurfaceStyle) =>
  new MeshStandardMaterial({ color: new Color(color), roughness });

function createMaterials(theme: BoardTheme) {
  const overlay = (name: OverlayName) => {
    const { color, opacity } = theme.overlays[name];
    return new MeshBasicMaterial({
      color: new Color(color),
      transparent: opacity < 1,
      opacity,
      toneMapped: false,
      // Together with the overlays' lift, keeps them from flickering on the surface.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -(theme.overlayDepthBias ?? 1),
    });
  };
  return {
    terrain: new Map(Object.entries(theme.terrain).map(([id, style]) => [id, surface(style)])),
    fallbackTerrain: surface(theme.fallbackTerrain),
    concealed: surface(theme.concealed),
    decorations: {
      canopy: surface(theme.decorations.canopy),
      trunk: surface(theme.decorations.trunk),
      rock: surface(theme.decorations.rock),
    },
    overlays: Object.fromEntries(
      (Object.keys(theme.overlays) as OverlayName[]).map((name) => [name, overlay(name)]),
    ) as Record<OverlayName, MeshBasicMaterial>,
  };
}

export type BoardGeometries = ReturnType<typeof createGeometries>;
export type BoardMaterials = ReturnType<typeof createMaterials>;

export interface BoardResources {
  readonly geometries: BoardGeometries;
  readonly materials: BoardMaterials;
  /** Frees GPU memory. Three.js uploads a resource again if it is drawn after all. */
  dispose(): void;
}

export function createBoardResources(theme: BoardTheme): BoardResources {
  const geometries = createGeometries();
  const materials = createMaterials(theme);
  const all: (BufferGeometry | Material)[] = [
    ...Object.values(geometries),
    ...materials.terrain.values(),
    materials.fallbackTerrain,
    materials.concealed,
    ...Object.values(materials.decorations),
    ...Object.values(materials.overlays),
  ];
  return {
    geometries,
    materials,
    dispose() {
      for (const resource of all) resource.dispose();
    },
  };
}
