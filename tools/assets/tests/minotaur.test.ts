/*
 * The clips of the Minotaur on the committed files, as Three.js poses them: contact with the ground, and
 * an axe that stays clear of the horns, the body and the ground. Metres at real size, +Y up, +Z forwards.
 */
import { readFileSync } from 'node:fs';

import {
  AnimationMixer,
  Box3,
  type Material,
  type Mesh,
  type Object3D,
  Raycaster,
  type SkinnedMesh,
  Vector3,
} from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { loadDefinitions } from '../src/definitions.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { readRig } from '../src/rig.ts';
import { assetPaths, createWorkspace } from '../src/workspace.ts';

// Rays through every pose of a dense model: seconds of work, and more on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const GROUND_TOLERANCE = 0.005;
/** Odd, so that samples also fall between the keys, which are at 30 per second. */
const SAMPLES = 49;
const CLIPS = ['idle', 'walk', 'melee-attack', 'receive-hit', 'charge-ready'];

const committed = createWorkspace();
const load = async (id: string) => {
  const definition = loadDefinitions(committed).find((each) => each.id === id);
  if (!definition) throw new Error(`${id} is not registered`);
  const { model } = await inspectGlb(readFileSync(assetPaths(committed, definition).glb));
  if (!model) throw new Error(`${id} cannot be loaded`);
  return model;
};

interface Vertex {
  mesh: SkinnedMesh;
  index: number;
}
let minotaur: Awaited<ReturnType<typeof load>>;
let axe: Object3D;
const vertices: Vertex[] = [];
const hooves: Record<'l' | 'r', Vertex[]> = { l: [], r: [] };

const place = ({ mesh, index }: Vertex) =>
  mesh.getVertexPosition(index, new Vector3()).applyMatrix4(mesh.matrixWorld);
const lowest = (points: Vertex[]) => Math.min(...points.map((point) => place(point).y));
const node = (name: string) => {
  const object = minotaur.scene.getObjectByName(name);
  if (!object) throw new Error(`There is no "${name}"`);
  return object;
};

/** For rays: Three.js keeps the bounds of the first pose. */
const refreshBounds = () => {
  minotaur.scene.traverse((object) => {
    if (!('isSkinnedMesh' in object)) return;
    const mesh = object as SkinnedMesh;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
  });
};

function sample<T>(name: string, measure: (share: number, seconds: number) => T): T[] {
  const clip = minotaur.animations.find((each) => each.name === name);
  if (!clip) throw new Error(`There is no clip "${name}"`);
  const mixer = new AnimationMixer(minotaur.scene);
  mixer.clipAction(clip).play();
  const results = Array.from({ length: SAMPLES }, (_, step) => {
    const share = step / SAMPLES;
    mixer.setTime(clip.duration * share);
    minotaur.scene.updateMatrixWorld(true);
    return measure(share, clip.duration * share);
  });
  mixer.stopAllAction();
  return results;
}

beforeAll(async () => {
  minotaur = await load('creature-minotaur');
  axe = (await load('weapon-minotaur-axe')).scene;
  minotaur.scene.updateMatrixWorld(true);
  minotaur.scene.traverse((object) => {
    if (!('isSkinnedMesh' in object)) return;
    const mesh = object as SkinnedMesh;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) throw new Error(`${mesh.name} has no skin`);
    for (let index = 0; index < position.count; index += 1) {
      const vertex = { mesh, index };
      vertices.push(vertex);
      const bone = mesh.skeleton.bones[skinIndex.getX(index)]?.name;
      if (skinWeight.getX(index) < 0.5 || place(vertex).y > 0.003) continue;
      if (bone === 'toe_l') hooves.l.push(vertex);
      if (bone === 'toe_r') hooves.r.push(vertex);
    }
  });
  expect(hooves.l.length).toBeGreaterThan(3);
  expect(hooves.r.length).toBe(hooves.l.length);
});

describe('the rig of the Minotaur', () => {
  it('keeps the names, parents and sockets of the humanoid, without its cloak', () => {
    const [humanoid, own] = [readRig('humanoid-v1'), readRig('minotaur-v1')];
    if (!humanoid || !own) throw new Error('A rig is missing');
    const parents = new Map(own.bones.map(({ name, parent }) => [name, parent]));
    for (const { name, parent } of humanoid.bones) {
      if (name.startsWith('cloak')) expect(parents.has(name)).toBe(false);
      else expect(parents.get(name), name).toBe(parent);
    }
    expect(own.sockets.map(({ name, bone }) => [name, bone]).toSorted()).toEqual(
      humanoid.sockets.map(({ name, bone }) => [name, bone]).toSorted(),
    );
  });

  it('has weights that add up to 1 on every vertex', () => {
    for (const { mesh, index } of vertices) {
      const weight = mesh.geometry.getAttribute('skinWeight');
      const sum = [0, 1, 2, 3].reduce((all, i) => all + weight.getComponent(index, i), 0);
      expect(Math.abs(sum - 1)).toBeLessThan(0.01);
    }
  });
});

describe('scale', () => {
  it('is that of a large creature: 1.5 to 1.8 times a person of 1.8 m', () => {
    const { min, max } = new Box3().setFromObject(minotaur.scene, true);
    const height = max.y - min.y;
    expect(height / 1.8).toBeGreaterThan(1.5);
    expect(height / 1.8).toBeLessThan(1.8);
  });
});

describe('contact with the ground', () => {
  it('covers every clip', () => {
    expect(minotaur.animations.map(({ name }) => name).toSorted()).toEqual(CLIPS.toSorted());
  });

  it.each(CLIPS)('nothing sinks in, and one hoof always stands: %s', (name) => {
    for (const { share, body, hoof } of sample(name, (share) => ({
      share,
      body: lowest(vertices),
      hoof: Math.min(lowest(hooves.l), lowest(hooves.r)),
    }))) {
      expect(body, `lowest point at ${share.toFixed(2)}`).toBeGreaterThan(-GROUND_TOLERANCE);
      expect(hoof, `standing hoof at ${share.toFixed(2)}`).toBeLessThan(GROUND_TOLERANCE);
    }
  });

  it('the standing hoof moves with the ground in the walk, without sliding', () => {
    for (const side of ['l', 'r'] as const) {
      const steps = sample('walk', (_, seconds) => ({
        seconds,
        points: hooves[side].map((vertex) => place(vertex)),
      }));
      const speeds: number[] = [];
      for (const [index, { seconds, points }] of steps.entries()) {
        const next = steps[index + 1];
        if (!next) continue;
        points.forEach((point, which) => {
          const later = next.points[which];
          if (!later || Math.max(point.y, later.y) > 0.002) return;
          speeds.push((point.z - later.z) / (next.seconds - seconds));
        });
      }
      expect(speeds.length).toBeGreaterThan(100);
      const mean = speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
      expect(mean).toBeGreaterThan(0.8);
      for (const speed of speeds) expect(Math.abs(speed - mean)).toBeLessThan(0.12 * mean);
    }
  });
});

describe('the horns', () => {
  /** Three lines along each horn: its middle, its underside and its back. In the axes of the head. */
  const lines = () => {
    const head = node('head');
    const points = vertices.flatMap(({ mesh, index }) => {
      const bone = mesh.skeleton.bones[mesh.geometry.attributes.skinIndex?.getX(index) ?? 0];
      const { name } = mesh.material as Material;
      return name === 'horn-ivory' && bone === head ? [place({ mesh, index })] : [];
    });
    const reach = Math.max(...points.map(({ x }) => x));
    return [-1, 1].flatMap((side) => {
      const rings = [0.35, 0.6, 0.8, 0.97].map((share) =>
        points.filter(({ x }) => Math.abs(x * side - share * reach) < 0.08),
      );
      const along = (pick: (ring: Vector3[]) => Vector3) =>
        rings.map((ring) => head.worldToLocal(pick(ring).clone()));
      const least = (axis: 'y' | 'z') => (ring: Vector3[]) =>
        ring.reduce((best, each) => (each[axis] < best[axis] ? each : best));
      const middle = (ring: Vector3[]) =>
        ring.reduce((sum, each) => sum.add(each), new Vector3()).divideScalar(ring.length);
      return [along(middle), along(least('y')), along(least('z'))];
    });
  };

  let horns: Vector3[][];
  beforeAll(() => {
    minotaur.scene.traverse((object) => {
      if ('isSkinnedMesh' in object) (object as SkinnedMesh).skeleton.pose();
    });
    minotaur.scene.updateMatrixWorld(true);
    horns = lines();
  });

  it.each(CLIPS)('stay clear of the shoulders, arms and back: %s', (name) => {
    const hits = sample(name, (share) => {
      const head = node('head');
      refreshBounds();
      return horns.flatMap((line) => {
        const points = line.map((point) => head.localToWorld(point.clone()));
        return points.slice(1).flatMap((to, index) => {
          const from = points[index] ?? to;
          const ray = new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to));
          return ray.intersectObject(minotaur.scene, true).flatMap(({ object, face, point }) => {
            const mesh = object as SkinnedMesh;
            const bone =
              mesh.skeleton.bones[mesh.geometry.attributes.skinIndex?.getX(face?.a ?? 0) ?? 0];
            if (bone === head || bone?.name === 'neck') return [];
            const spot = point.toArray().map((value) => value.toFixed(2));
            return [`${bone?.name ?? '?'} at ${share.toFixed(2)}: ${spot.join(', ')}`];
          });
        });
      });
    });
    expect(hits.flat()).toEqual([]);
  });
});

describe('the axe', () => {
  /** Lines along the shaft and along the outline of the blades, in the axes of the axe. */
  const lines = () => {
    const box = new Box3().setFromObject(axe, true);
    const head = 0.98;
    const reach = box.max.x;
    const at = (x: number, y: number) => new Vector3(x, y, 0);
    const corners = [at(0.265, head + 0.345), at(reach, head), at(0.265, head - 0.345)];
    const other = corners.map(({ x, y }) => at(-x, y));
    const outline = [corners, other].flatMap(([a, b, c]) =>
      a && b && c
        ? [
            [a, b],
            [b, c],
            [a, c],
          ]
        : [],
    );
    return [[at(0, box.min.y), at(0, box.max.y)], ...outline] as [Vector3, Vector3][];
  };

  it.each(CLIPS)('stays out of the body, the horns and the ground: %s', (name) => {
    const segments = lines();
    const hits = sample(name, (share) => {
      const hand = node('socket_hand_r');
      const grip = hand.localToWorld(new Vector3());
      refreshBounds();
      return segments.flatMap(([a, b]) => {
        const [from, to] = [hand.localToWorld(a.clone()), hand.localToWorld(b.clone())];
        const ray = new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to));
        return [
          ...ray
            .intersectObject(minotaur.scene, true)
            // The fist around the grip.
            .filter(({ point }) => point.distanceTo(grip) > 0.24)
            .map(({ object, point }) => {
              const spot = point.toArray().map((value) => value.toFixed(2));
              return `${(object as Mesh).name} at ${share.toFixed(2)}: ${spot.join(', ')}`;
            }),
          ...(Math.min(from.y, to.y) < 0.02 ? [`ground at ${share.toFixed(2)}`] : []),
        ];
      });
    });
    expect(hits.flat()).toEqual([]);
  });

  it('comes down from above the head, in front of the body, edge first', () => {
    const path = sample('melee-attack', (share) => {
      const hand = node('socket_hand_r');
      const head = hand.localToWorld(new Vector3(0, 0.98, 0));
      const edge = hand.localToWorld(new Vector3(1, 0.98, 0)).sub(head);
      return { share, head, edge };
    });
    const highest = path.reduce((best, each) => (each.head.y > best.head.y ? each : best));
    const furthest = path.reduce((best, each) => (each.head.z > best.head.z ? each : best));
    expect(highest.share).toBeLessThan(furthest.share);
    expect(highest.head.y).toBeGreaterThan(2.6);
    expect(furthest.head.z).toBeGreaterThan(1.5);
    const after = path.filter(({ share }) => share > furthest.share && share < 0.75);
    expect(Math.min(...after.map(({ head }) => head.y))).toBeLessThan(1.1);
    // Where the axe is fastest, an edge leads and not a flat.
    const steps = path.slice(1).map((now, index) => {
      const before = path[index] ?? now;
      return { edge: before.edge, travel: now.head.clone().sub(before.head) };
    });
    const { edge, travel } = steps.reduce((best, each) =>
      each.travel.length() > best.travel.length() ? each : best,
    );
    expect(Math.abs(travel.normalize().dot(edge.normalize()))).toBeGreaterThan(0.85);
  });

  it.each(['melee-attack', 'receive-hit', 'charge-ready'])(
    '%s starts and ends in the pose of idle',
    (name) => {
      const pose = (clip: string, end: boolean) => {
        const found = minotaur.animations.find((each) => each.name === clip);
        return new Map(
          found?.tracks.map((track) => {
            const size = track.getValueSize();
            return [
              track.name,
              [...(end ? track.values.slice(-size) : track.values.slice(0, size))],
            ];
          }),
        );
      };
      const idle = pose('idle', false);
      for (const end of [false, true]) {
        for (const [track, values] of pose(name, end)) {
          const wanted = idle.get(track);
          if (!wanted) throw new Error(`idle has no ${track}`);
          // A rotation and its negative are the same.
          const difference = Math.min(
            ...[1, -1].map((sign) =>
              Math.hypot(...values.map((value, i) => value - sign * (wanted[i] ?? 0))),
            ),
          );
          expect(difference, track).toBeLessThan(0.08);
        }
      }
    },
  );
});
