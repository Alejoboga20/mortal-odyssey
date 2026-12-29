/*
 * The conventions of docs/art-direction/ART_FOUNDATION.md, on the committed models. Every check is
 * also shown to fail on a broken model, because a check that never fails proves nothing.
 */
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

import {
  AnimationClip,
  Box3,
  type BufferGeometry,
  type Color,
  type Object3D,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';

import {
  buildManifest,
  checkExpectations,
  checkRegistry,
  checkStructure,
  describeAsset,
  generatorHash,
  previewHash,
  writeBuildRecord,
  writeManifest,
  writeValidationReports,
} from '../src/assets.ts';
import { CATEGORY_BUDGETS } from '../src/budgets.ts';
import { definitionSchema, loadDefinitions } from '../src/definitions.ts';
import { sha256 } from '../src/files.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { checkRig, readRig } from '../src/rig.ts';
import { assetPaths, createWorkspace, repositoryRoot } from '../src/workspace.ts';
import { createGlb } from './glb.ts';
import { register, temporaryWorkspace, triangle, write } from './temporary-workspace.ts';

const committed = createWorkspace();
const definitions = loadDefinitions(committed);
const find = (id: string) => {
  const definition = definitions.find((each) => each.id === id);
  if (!definition) throw new Error(`${id} is not registered`);
  return definition;
};
const inspect = async (id: string) => {
  const { model, runtime } = await inspectGlb(readFileSync(assetPaths(committed, find(id)).glb));
  if (!model || !runtime) throw new Error(`${id} cannot be loaded`);
  return { ...model, runtime };
};
const node = (root: Object3D, name: string) => {
  const object = root.getObjectByName(name);
  if (!object) throw new Error(`There is no "${name}"`);
  return object;
};
const codes = (issues: { code: string }[]) => [...new Set(issues.map(({ code }) => code))];

describe('the humanoid rig', () => {
  const rig = readRig('humanoid-v1');
  if (!rig) throw new Error('There is no rig');

  it('has the sockets of the Art Direction Document', () => {
    const document = readFileSync(
      path.join(repositoryRoot, 'docs/art-direction/ART_DIRECTION_DOCUMENT.md'),
      'utf8',
    );
    const names = [...document.matchAll(/^\| (socket_\w+) /gm)].map(([, name]) => name);
    expect(rig.sockets.map(({ name }) => name)).toEqual(names);
    expect(rig.sockets).toHaveLength(9);
  });

  it('accepts the soldier', async () => {
    const { scene, animations } = await inspect('character-soldier');
    expect(checkRig(rig, scene, animations)).toEqual([]);
  });

  it.each<[string, (scene: Object3D) => void]>([
    ['MISSING_SOCKET', (scene) => node(scene, 'socket_hand_r').removeFromParent()],
    ['WRONG_SOCKET', (scene) => node(scene, 'socket_hand_r').rotateX(0.2)],
    ['WRONG_SOCKET', (scene) => node(scene, 'socket_head').translateY(0.05)],
    ['WRONG_HIERARCHY', (scene) => node(scene, 'chest').add(node(scene, 'socket_hand_l'))],
    ['MISSING_BONE', (scene) => (node(scene, 'lower_arm_l').name = 'forearm')],
    ['WRONG_REST_POSE', (scene) => node(scene, 'foot_l').translateX(0.03)],
  ])('reports %s', async (code, damage) => {
    const { scene } = await inspect('character-soldier');
    damage(scene);
    expect(codes(checkRig(rig, scene, []))).toContain(code);
  });

  it('reports models without skin, and clips that move nothing or something else', async () => {
    const { scene } = await inspect('column-test');
    expect(codes(checkRig(rig, scene, []))).toContain('NOT_SKINNED');

    const soldier = await inspect('character-soldier');
    const [clip] = soldier.animations;
    if (!clip) throw new Error('There is no clip');
    const still = new AnimationClip('still', 1, []);
    expect(codes(checkRig(rig, soldier.scene, [still]))).toEqual(['STILL_CLIP']);
    for (const track of clip.tracks) track.name = track.name.replace(/^.*\./, 'cloak.');
    expect(codes(checkRig(rig, soldier.scene, [clip]))).toEqual(['UNKNOWN_CHANNEL']);
  });
});

describe('origin and orientation', () => {
  const turned = async (id: string, change: (scene: Object3D) => void) => {
    const model = await inspect(id);
    expect(checkStructure(find(id), model)).toEqual([]);
    change(model.scene);
    model.scene.updateMatrixWorld(true);
    return codes(checkStructure(find(id), model));
  };

  it('notices a weapon that points down, or is not held by its grip', async () => {
    expect(await turned('weapon-bronze-xiphos', (scene) => scene.rotateZ(Math.PI))).toContain(
      'MISPLACED_NODE',
    );
    expect(await turned('weapon-bronze-xiphos', (scene) => scene.translateX(1))).toContain(
      'ORIGIN_OUTSIDE',
    );
  });

  it('notices a character that faces backwards', async () => {
    expect(await turned('character-soldier', (scene) => scene.rotateY(Math.PI))).toContain(
      'MISPLACED_NODE',
    );
  });

  it('notices a tile whose surface is not at the origin', async () => {
    expect(await turned('terrain-plains-001', (scene) => scene.translateY(0.1))).toEqual([
      'NOT_ON_SURFACE',
    ]);
  });
});

describe('terrain tiles', () => {
  const RIM_HEIGHT = -0.02;
  const PLAIN_EDGE = ['0.13 -0.020', '0.50 -0.020'];
  const PATH_EDGE = ['0.13 0.000', '0.50 -0.020'];
  const tiles = definitions.filter(({ category }) => category === 'terrain');
  /** Heights and positions of the vertices along one edge, seen from the middle of that edge. */
  const edgeOf = (scene: Object3D, edge: number) => {
    const angle = (edge * Math.PI) / 3;
    const outwards = new Vector3(Math.cos(angle), 0, -Math.sin(angle));
    const along = new Vector3(-outwards.z, 0, outwards.x);
    const found = new Set<string>();
    scene.updateMatrixWorld(true);
    for (const name of ['surface', 'base']) {
      node(scene, name).traverse((object) => {
        if (!('geometry' in object)) return;
        const { geometry } = object as unknown as {
          geometry: BufferGeometry;
        };
        const positions = geometry.getAttribute('position');
        for (let index = 0; index < positions.count; index += 1) {
          const point = object.localToWorld(new Vector3().fromBufferAttribute(positions, index));
          if (Math.abs(point.dot(outwards) - Math.sqrt(3) / 2) > 2e-3) continue;
          // Below the rim, turf hangs over the sides irregularly. Neighbours hide it.
          if (point.y < RIM_HEIGHT - 0.001) continue;
          // The neighbour sees the same edge the other way round.
          found.add(`${Math.abs(point.dot(along)).toFixed(2)} ${point.y.toFixed(3)}`);
        }
      });
    }
    return [...found].sort();
  };

  it('have edges that differ only where a path crosses, so that any of them fit in any turn', async () => {
    let paths = 0;
    for (const { id, parameters } of tiles) {
      const path = (parameters?.path ?? []) as number[];
      const { scene } = await inspect(id);
      for (let edge = 0; edge < 6; edge += 1) {
        const crosses = path.includes(edge);
        paths += Number(crosses);
        expect(edgeOf(scene, edge), `${id}, edge ${edge}`).toEqual(
          crosses ? PATH_EDGE : PLAIN_EDGE,
        );
      }
    }
    // Two of the plains and two of the forest, with two ends each.
    expect(paths).toBe(8);
  });

  it('keep surface and base within the budget of a tile, and decoration inside', async () => {
    for (const { id } of tiles) {
      const { scene } = await inspect(id);
      let ground = 0;
      for (const name of ['surface', 'base']) {
        node(scene, name).traverse((object) => {
          if (!('geometry' in object)) return;
          const { geometry } = object as unknown as {
            geometry: BufferGeometry;
          };
          ground += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
        });
      }
      expect(ground).toBeGreaterThanOrEqual(30);
      expect(ground).toBeLessThanOrEqual(300);
      const { min, max } = new Box3().setFromObject(node(scene, 'decorations'), true);
      for (const value of [min.x, min.z, max.x, max.z]) expect(Math.abs(value)).toBeLessThan(1);
    }
  });
});

describe('materials', () => {
  it('have the values of their preset, whatever asset uses them', async () => {
    const seen = new Map<string, string>();
    for (const { id, review } of definitions) {
      if (!review) continue;
      const { scene } = await inspect(id);
      scene.traverse((object) => {
        if (!('material' in object)) return;
        for (const material of [object.material].flat() as {
          name: string;
          color: Color;
          roughness: number;
          metalness: number;
        }[]) {
          expect(material.name, id).not.toBe('');
          const { color, roughness, metalness } = material;
          const values = [color.getHexString(), roughness.toFixed(3), metalness.toFixed(3)].join();
          expect(seen.get(material.name) ?? values, `${material.name} in ${id}`).toBe(values);
          seen.set(material.name, values);
        }
      });
    }
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe('budgets', () => {
  it('come from the category, and warn when exceeded', async () => {
    const { runtime } = await inspect('weapon-bronze-xiphos');
    const definition = find('weapon-bronze-xiphos');
    expect(checkExpectations(definition, 1, runtime)).toEqual([]);
    const limit = CATEGORY_BUDGETS.weapons?.triangles.limit ?? 0;
    const statistics = { ...runtime.statistics, triangleCount: limit + 1, materialCount: 4 };
    expect(
      checkExpectations(definition, 1, { ...runtime, statistics }).map(({ message }) => message),
    ).toEqual([
      expect.stringContaining(`${limit + 1} triangles`),
      expect.stringContaining('4 materials'),
    ]);
  });

  it('count a character together with its equipment', async () => {
    const { manifest } = await buildManifest(committed, definitions);
    const count = (id: string) =>
      manifest.assets.find((asset) => asset.id === id)?.runtime?.triangleCount ?? NaN;
    const soldier = manifest.assets.find(({ id }) => id === 'character-soldier');
    expect(soldier?.equipment).toHaveLength(3);
    expect(soldier?.equipped?.triangleCount).toBe(
      count('character-soldier') +
        (soldier?.equipment ?? []).reduce((sum, { asset }) => sum + count(asset), 0),
    );
    expect(soldier?.equipped?.triangleCount).toBeLessThanOrEqual(10_000);
  });

  it('refuse equipment that belongs to another socket', async () => {
    const changed = definitions.map((definition) =>
      definition.id === 'helmet-corinthian'
        ? { ...definition, attachment: 'socket_back' as const }
        : definition,
    );
    const { manifest } = await buildManifest(committed, changed);
    const soldier = manifest.assets.find(({ id }) => id === 'character-soldier');
    expect(codes(soldier?.issues ?? [])).toEqual(['UNSUITABLE_EQUIPMENT']);
  });
});

describe('records', () => {
  it('depend on the parameters of the generator', () => {
    const hash = (parameters?: Record<string, number>) =>
      generatorHash(committed, 'terrain/plains', parameters);
    expect(hash({ seed: 1 })).toBe(hash({ seed: 1 }));
    expect(new Set([hash(), hash({ seed: 1 }), hash({ seed: 2 })]).size).toBe(3);
  });

  it('link the preview of a character to its equipment', () => {
    const soldier = find('character-soldier');
    const alone = { ...soldier, equipment: undefined };
    expect(previewHash(committed, alone, 'model')).toBe('model');
    expect(previewHash(committed, soldier, 'model')).not.toBe('model');
  });

  it('notice a missing icon, a wrong icon and an outdated validation report', async () => {
    const workspace = temporaryWorkspace();
    const input = {
      ...triangle,
      icon: { direction: [0, -1, 0], roll: 0 },
      review: { reference: 'GR-00', status: 'pending' },
    };
    register(workspace, input);
    const definition = definitionSchema.parse(input);
    const paths = assetPaths(workspace, definition);
    const glb = createGlb();
    write(paths.glb, glb);
    const found = async () => codes((await describeAsset(workspace, definition))?.issues ?? []);
    expect(await found()).toContain('NO_ICON');

    const count = { objectCount: 1, vertexCount: 3, polygonCount: 1 };
    const record = {
      blenderVersion: '4.5',
      glbSha256: sha256(glb),
      source: { ...count, triangleCount: 1, materialCount: 0 },
    };
    write(paths.icon, 'not an image');
    writeBuildRecord(paths.buildRecord, { ...record, iconGlbSha256: 'of another model' });
    expect(await found()).toContain('NO_ICON');
    writeBuildRecord(paths.buildRecord, { ...record, iconGlbSha256: sha256(glb) });
    expect(await found()).toContain('INVALID_ICON');

    const built = await buildManifest(workspace, [definition]);
    writeManifest(workspace, built.manifest);
    writeValidationReports(workspace, [definition], built.manifest);
    expect(checkRegistry(workspace, [definition], built)).toEqual([]);
    rmSync(paths.validation);
    expect(checkRegistry(workspace, [definition], built)).toEqual([
      expect.stringContaining('validation report is outdated'),
    ]);
  });

  it('never call technical validation an artistic approval', () => {
    // What the product owner has approved. Add an asset only after an explicit decision.
    const approved = [
      'architecture-doric-kit',
      'building-temple-ares',
      'building-temple-base',
      'building-temple-unfinished',
      'building-temple-zeus',
      'character-philosopher',
      'character-philosopher-young',
      'character-soldier',
      'creature-minotaur',
      'helmet-corinthian',
      'item-amphora',
      'prop-cypress-tree-001',
      'prop-olive-tree-001',
      'shield-round-bronze',
      'terrain-forest-001',
      'terrain-forest-002',
      'terrain-forest-003',
      'terrain-forest-004',
      'terrain-plains-001',
      'terrain-plains-002',
      'terrain-plains-003',
      'terrain-plains-004',
      'weapon-bronze-xiphos',
      'weapon-hoplite-spear',
      'weapon-minotaur-axe',
      'weapon-philosophical-tome',
    ];
    const marked = definitions.filter(({ review }) => review?.status === 'approved');
    expect(marked.map(({ id }) => id).toSorted()).toEqual(approved);
  });
});
