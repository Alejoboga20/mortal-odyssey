/*
 * The shared clips of the humanoid, on the committed soldier as Three.js poses it: contact with the
 * ground, and the thrust of the spear. Metres at real size, +Y up, +Z forwards.
 */
import { readFileSync } from 'node:fs';

import {
  AnimationMixer,
  type Mesh,
  type Object3D,
  Raycaster,
  type SkinnedMesh,
  Vector3,
} from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

import { loadDefinitions } from '../src/definitions.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { assetPaths, createWorkspace } from '../src/workspace.ts';

const GROUND_TOLERANCE = 0.005;
/** Odd, so that samples also fall between the keys, which are at 30 per second. */
const SAMPLES = 49;
const CLIPS = ['idle', 'walk', 'melee-attack', 'melee-thrust'];

const committed = createWorkspace();
const load = async (id: string) => {
  const definition = loadDefinitions(committed).find((each) => each.id === id);
  if (!definition) throw new Error(`${id} is not registered`);
  const { model } = await inspectGlb(readFileSync(assetPaths(committed, definition).glb));
  if (!model) throw new Error(`${id} cannot be loaded`);
  return model;
};
const isSkinned = (object: Object3D): object is SkinnedMesh => 'isSkinnedMesh' in object;

interface Vertex {
  mesh: SkinnedMesh;
  index: number;
}
let soldier: Awaited<ReturnType<typeof load>>;
const vertices: Vertex[] = [];
/** The underside of each foot. */
const soles: Record<'l' | 'r', Vertex[]> = { l: [], r: [] };

const place = ({ mesh, index }: Vertex) =>
  mesh.getVertexPosition(index, new Vector3()).applyMatrix4(mesh.matrixWorld);
const lowest = (points: Vertex[]) => Math.min(...points.map((point) => place(point).y));
const node = (name: string) => {
  const object = soldier.scene.getObjectByName(name);
  if (!object) throw new Error(`There is no "${name}"`);
  return object;
};

/** Poses the soldier at each moment of a clip and measures. */
function sample<T>(name: string, measure: (share: number, seconds: number) => T): T[] {
  const clip = soldier.animations.find((each) => each.name === name);
  if (!clip) throw new Error(`There is no clip "${name}"`);
  const mixer = new AnimationMixer(soldier.scene);
  mixer.clipAction(clip).play();
  const results = Array.from({ length: SAMPLES }, (_, step) => {
    const share = step / SAMPLES;
    mixer.setTime(clip.duration * share);
    soldier.scene.updateMatrixWorld(true);
    return measure(share, clip.duration * share);
  });
  mixer.stopAllAction();
  return results;
}

beforeAll(async () => {
  soldier = await load('character-soldier');
  soldier.scene.updateMatrixWorld(true);
  soldier.scene.traverse((mesh) => {
    if (!isSkinned(mesh)) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) throw new Error(`${mesh.name} has no skin`);
    for (let index = 0; index < position.count; index += 1) {
      const vertex = { mesh, index };
      vertices.push(vertex);
      const bone = mesh.skeleton.bones[skinIndex.getX(index)]?.name;
      if (skinWeight.getX(index) < 0.5 || place(vertex).y > 0.003) continue;
      if (bone === 'foot_l') soles.l.push(vertex);
      if (bone === 'foot_r') soles.r.push(vertex);
    }
  });
  expect(soles.l.length).toBeGreaterThan(3);
  expect(soles.r.length).toBe(soles.l.length);
});

describe('contact with the ground', () => {
  it('covers every clip', () => {
    expect(soldier.animations.map(({ name }) => name).toSorted()).toEqual(CLIPS.toSorted());
  });

  it.each(CLIPS)('nothing sinks in, and one foot always stands: %s', (name) => {
    for (const { share, body, foot } of sample(name, (share) => ({
      share,
      body: lowest(vertices),
      foot: Math.min(lowest(soles.l), lowest(soles.r)),
    }))) {
      expect(body, `lowest point at ${share.toFixed(2)}`).toBeGreaterThan(-GROUND_TOLERANCE);
      expect(foot, `standing foot at ${share.toFixed(2)}`).toBeLessThan(GROUND_TOLERANCE);
    }
  });

  it('the standing foot moves with the ground in the walk, without sliding', () => {
    for (const side of ['l', 'r'] as const) {
      const steps = sample('walk', (_, seconds) => ({
        seconds,
        points: soles[side].map((vertex) => place(vertex)),
      }));
      const speeds: number[] = [];
      for (const [index, { seconds, points }] of steps.entries()) {
        const next = steps[index + 1];
        if (!next) continue;
        // A point that touches the ground now and at the next moment must not move over it.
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

describe('melee-thrust', () => {
  const GRIP = new Vector3(0, 0, 0);
  /** Ends of the spear, in its own axes. */
  const measureSpear = (spear: Object3D) => {
    let [butt, tip] = [0, 0];
    spear.traverse((object) => {
      if (!('isMesh' in object)) return;
      const { geometry } = object as Mesh;
      geometry.computeBoundingBox();
      butt = Math.min(butt, geometry.boundingBox?.min.y ?? 0);
      tip = Math.max(tip, geometry.boundingBox?.max.y ?? 0);
    });
    return [new Vector3(0, butt, 0), new Vector3(0, tip, 0)] as const;
  };

  it('leads with the point, along the direction of attack', async () => {
    const [, tip] = measureSpear((await load('weapon-hoplite-spear')).scene);
    const path = sample('melee-thrust', (share) => {
      const hand = node('socket_hand_r');
      const point = hand.localToWorld(tip.clone());
      return { share, point, direction: point.clone().sub(hand.localToWorld(GRIP.clone())) };
    });
    const furthest = path.reduce((best, each) => (each.point.z > best.point.z ? each : best));
    const drawn = path
      .filter(({ share }) => share < furthest.share && share > 0.2)
      .reduce((best, each) => (each.point.z < best.point.z ? each : best));
    const travel = furthest.point.clone().sub(drawn.point);
    expect(travel.z).toBeGreaterThan(0.6);
    expect(Math.hypot(travel.x, travel.y)).toBeLessThan(0.2 * travel.z);
    expect(furthest.share - drawn.share).toBeLessThan(0.3);

    const thrust = path.filter(({ share }) => share >= drawn.share && share <= furthest.share);
    expect(thrust.length).toBeGreaterThan(5);
    for (const { share, direction } of thrust) {
      const forwards = direction.normalize().z;
      expect(forwards, `at ${share.toFixed(2)}`).toBeGreaterThan(Math.cos(Math.PI / 12));
    }
  });

  it('keeps the shaft out of the body, the shield and the ground', async () => {
    const [butt, tip] = measureSpear((await load('weapon-hoplite-spear')).scene);
    const shield = (await load('shield-round-bronze')).scene;
    const helmet = (await load('helmet-corinthian')).scene;
    node('socket_hand_l').add(shield);
    node('socket_head').add(helmet);
    const hits = sample('melee-thrust', (share) => {
      const hand = node('socket_hand_r');
      const [grip, from, to] = [GRIP, butt, tip].map((end) => hand.localToWorld(end.clone()));
      if (!grip || !from || !to) throw new Error('The spear has no ends');
      soldier.scene.traverse((object) => {
        // Three.js keeps the bounds of the first pose.
        if (!isSkinned(object)) return;
        object.computeBoundingSphere();
        object.computeBoundingBox();
      });
      const ray = new Raycaster(from, to.clone().sub(from).normalize(), 0, from.distanceTo(to));
      return [
        ...ray
          .intersectObject(soldier.scene, true)
          // The fist around the grip.
          .filter(({ point }) => point.distanceTo(grip) > 0.12)
          .map(
            ({ object, point }) => `${object.name} at ${share.toFixed(2)}, y ${point.y.toFixed(2)}`,
          ),
        ...(Math.min(from.y, to.y) < 0.02 ? [`ground at ${share.toFixed(2)}`] : []),
      ];
    });
    shield.removeFromParent();
    helmet.removeFromParent();
    expect(hits.flat()).toEqual([]);
  });

  it.each(['melee-attack', 'melee-thrust'])('%s starts and ends in the pose of idle', (name) => {
    const pose = (clip: string, end: boolean) => {
      const found = soldier.animations.find((each) => each.name === clip);
      return new Map(
        found?.tracks.map((track) => {
          const size = track.getValueSize();
          return [track.name, [...(end ? track.values.slice(-size) : track.values.slice(0, size))]];
        }),
      );
    };
    const idle = pose('idle', false);
    for (const end of [false, true]) {
      for (const [track, values] of pose(name, end)) {
        const wanted = idle.get(track);
        if (!wanted) throw new Error(`idle has no ${track}`);
        // Breathing makes a small difference.
        const difference = Math.hypot(...values.map((value, i) => value - (wanted[i] ?? 0)));
        expect(difference, track).toBeLessThan(0.06);
      }
    }
  });
});
