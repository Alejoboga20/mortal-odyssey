/*
 * What forest tiles promise beside the rules for every tile, which art-foundation.test.ts checks: the
 * path crossings of the plains, room for a token, and trees that stay on their tile. Measured on the
 * committed models. The generator, not this test, keeps trunks and plants beside the path.
 */
import { readFileSync } from 'node:fs';

import { type BufferGeometry, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { loadDefinitions } from '../src/definitions.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { assetPaths, createWorkspace } from '../src/workspace.ts';

const APOTHEM = Math.sqrt(3) / 2;
/** Radius of the selection indicator is 0.48. Crowns may hang over it, but not over the token. */
const TOKEN_RADIUS = 0.3;
const FREE_GROUND = 0.5;

const workspace = createWorkspace();
const definitions = loadDefinitions(workspace);
const forests = definitions.filter(({ generator }) => generator === 'terrain/forest');
const plains = definitions.filter(({ generator }) => generator === 'terrain/plains');
const pathOf = ({ parameters }: (typeof definitions)[number]) =>
  (parameters?.path ?? []) as number[];

interface Vertex {
  readonly at: Vector3;
  readonly color: readonly number[];
}
async function load(definition: (typeof definitions)[number]) {
  const { model } = await inspectGlb(readFileSync(assetPaths(workspace, definition).glb));
  if (!model) throw new Error(`${definition.id} cannot be loaded`);
  model.scene.updateMatrixWorld(true);
  return model.scene;
}
function vertices(scene: Object3D, name: string): Vertex[] {
  const found: Vertex[] = [];
  const part = scene.getObjectByName(name);
  if (!part) throw new Error(`There is no "${name}"`);
  part.traverse((object) => {
    if (!('geometry' in object)) return;
    const geometry = object.geometry as BufferGeometry;
    const [positions, colors] = [geometry.getAttribute('position'), geometry.getAttribute('color')];
    for (let index = 0; index < positions.count; index += 1) {
      found.push({
        at: object.localToWorld(new Vector3().fromBufferAttribute(positions, index)),
        color: [colors.getX(index), colors.getY(index), colors.getZ(index)],
      });
    }
  });
  return found;
}
const outwards = (edge: number) =>
  new Vector3(Math.cos((edge * Math.PI) / 3), 0, -Math.sin((edge * Math.PI) / 3));
const fromMiddle = ({ at }: Vertex) => Math.hypot(at.x, at.z);

describe('forest tiles', () => {
  it('come in the variants of the plains', () => {
    const variants = (tiles: typeof definitions) => tiles.map((tile) => pathOf(tile));
    expect(variants(forests)).toEqual(variants(plains));
    expect(forests).toHaveLength(4);
  });

  it('continue the path of the plains in the same place, height and color', async () => {
    const gates = async (tile: (typeof definitions)[number]) => {
      const surface = vertices(await load(tile), 'surface');
      return pathOf(tile).map((edge) => {
        const side = outwards(edge);
        const along = new Vector3(-side.z, 0, side.x);
        const onEdge = surface.filter(
          ({ at }) => Math.abs(at.dot(side) - APOTHEM) < 2e-3 && Math.abs(at.dot(along)) < 0.2,
        );
        expect(onEdge.length).toBeGreaterThan(0);
        return {
          reach: Math.max(...onEdge.map(({ at }) => Math.abs(at.dot(along)))).toFixed(3),
          height: Math.max(...onEdge.map(({ at }) => Math.abs(at.y))).toFixed(3),
          // The brightest vertex is the path. Its neighbours belong to the grass beside it.
          color: onEdge
            .reduce((best, each) => ((each.color[0] ?? 0) > (best.color[0] ?? 0) ? each : best))
            .color.map((channel) => channel.toFixed(2)),
        };
      });
    };
    const all = (await Promise.all([...plains, ...forests].map(gates))).flat();
    expect(all).toHaveLength(8);
    for (const gate of all) expect(gate).toEqual(all[0]);
  });

  it('leave room for a token, and keep everything on the tile', async () => {
    for (const tile of forests) {
      const scene = await load(tile);
      const [trees, plants] = [vertices(scene, 'trees'), vertices(scene, 'decorations')];
      expect(Math.min(...trees.map(fromMiddle)), tile.id).toBeGreaterThan(TOKEN_RADIUS);
      const low = [...trees, ...plants].filter(({ at }) => at.y < 0.2);
      expect(Math.min(...low.map(fromMiddle)), tile.id).toBeGreaterThan(FREE_GROUND - 0.05);
      for (const edge of [0, 1, 2, 3, 4, 5]) {
        const reach = Math.max(...[...trees, ...plants].map(({ at }) => at.dot(outwards(edge))));
        expect(reach, `${tile.id}, edge ${edge}`).toBeLessThan(APOTHEM + 0.002);
      }
      // Trees of the exploration board are 0.5 to 1.2 times as tall as a person: 1.8 m at scale 0.62.
      const height = Math.max(...trees.map(({ at }) => at.y)) / (1.8 * 0.62);
      expect(height).toBeGreaterThan(0.5);
      expect(height).toBeLessThan(1.2);
    }
  });

  it('have one material, whatever grows on them', async () => {
    for (const tile of forests) {
      const { runtime } = await inspectGlb(readFileSync(assetPaths(workspace, tile).glb));
      expect(runtime?.statistics).toMatchObject({ materialCount: 1, meshCount: 4 });
    }
  });
});
