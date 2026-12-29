/*
 * GR-02 on the committed files, as Three.js poses them: the shared skeleton and clips, contact with
 * the ground, and the way of the tome. Metres at real size, +Y up, +Z forwards.
 */
import { readFileSync } from 'node:fs';

import { AnimationMixer, type Object3D, type SkinnedMesh, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

import { loadDefinitions } from '../src/definitions.ts';
import { inspectGlb } from '../src/inspect-glb.ts';
import { checkRig, readRig } from '../src/rig.ts';
import { assetPaths, createWorkspace } from '../src/workspace.ts';

const GROUND_TOLERANCE = 0.005;
/** Odd, so that samples also fall between the keys, which are at 30 per second. */
const SAMPLES = 31;
const SHARED = ['idle', 'walk', 'melee-attack', 'melee-thrust'];
const CLIPS = [...SHARED, 'melee-tome', 'idle-ponder'];

const committed = createWorkspace();
const load = async (id: string) => {
  const definition = loadDefinitions(committed).find((each) => each.id === id);
  if (!definition) throw new Error(`${id} is not registered`);
  const { model } = await inspectGlb(readFileSync(assetPaths(committed, definition).glb));
  if (!model) throw new Error(`${id} cannot be loaded`);
  return model;
};
type Model = Awaited<ReturnType<typeof load>>;
const isSkinned = (object: Object3D): object is SkinnedMesh => 'isSkinnedMesh' in object;
const node = ({ scene }: Model, name: string) => {
  const object = scene.getObjectByName(name);
  if (!object) throw new Error(`There is no "${name}"`);
  return object;
};
const clipOf = ({ animations }: Model, name: string) => {
  const clip = animations.find((each) => each.name === name);
  if (!clip) throw new Error(`There is no clip "${name}"`);
  return clip;
};

/** Poses the character at each moment of a clip and measures. */
function sample<T>(model: Model, name: string, measure: (share: number) => T): T[] {
  const clip = clipOf(model, name);
  const mixer = new AnimationMixer(model.scene);
  mixer.clipAction(clip).play();
  const results = Array.from({ length: SAMPLES }, (_, step) => {
    mixer.setTime((clip.duration * step) / SAMPLES);
    model.scene.updateMatrixWorld(true);
    return measure(step / SAMPLES);
  });
  mixer.stopAllAction();
  return results;
}

let philosopher: Model;
let tomePoints: Vector3[];
beforeAll(async () => {
  philosopher = await load('character-philosopher');
  const { scene } = await load('weapon-philosophical-tome');
  scene.updateMatrixWorld(true);
  tomePoints = [];
  scene.traverse((object) => {
    if (!('geometry' in object)) return;
    const { position } = (object as SkinnedMesh).geometry.attributes;
    if (!position) return;
    for (let index = 0; index < position.count; index += 1) {
      const point = new Vector3(position.getX(index), position.getY(index), position.getZ(index));
      tomePoints.push(object.localToWorld(point));
    }
  });
});

describe('compatibility with the soldier', () => {
  it.each(['character-philosopher', 'character-philosopher-young'])(
    '%s has the skeleton, the rest pose and the sockets of humanoid-v1',
    async (id) => {
      const rig = readRig('humanoid-v1');
      if (!rig) throw new Error('There is no rig');
      const { scene, animations } = await load(id);
      expect(checkRig(rig, scene, animations)).toEqual([]);
      expect(animations.map(({ name }) => name).toSorted()).toEqual(CLIPS.toSorted());
    },
  );

  it('attacks from the guard of idle, and returns to it', () => {
    const idle = new Map(
      clipOf(philosopher, 'idle').tracks.map((track) => [
        track.name,
        [...track.values.slice(0, track.getValueSize())],
      ]),
    );
    for (const { name, values, ...track } of clipOf(philosopher, 'melee-tome').tracks) {
      const size = values.length / track.times.length;
      const wanted = idle.get(name);
      if (!wanted) throw new Error(`idle has no ${name}`);
      for (const key of [values.slice(0, size), values.slice(-size)]) {
        const difference = Math.hypot(...[...key].map((value, i) => value - (wanted[i] ?? 0)));
        // Breathing makes a small difference.
        expect(difference, name).toBeLessThan(0.06);
      }
    }
  });
});

describe('contact with the ground', () => {
  it.each(CLIPS)('nothing sinks in, and one foot always stands: %s', (name) => {
    const meshes: SkinnedMesh[] = [];
    philosopher.scene.traverse((object) => {
      if (isSkinned(object)) meshes.push(object);
    });
    const point = new Vector3();
    for (const [step, lowest] of sample(philosopher, name, () => {
      let found = Infinity;
      for (const mesh of meshes) {
        const { count } = mesh.geometry.getAttribute('position');
        for (let index = 0; index < count; index += 1) {
          mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
          found = Math.min(found, point.y);
        }
      }
      return found;
    }).entries()) {
      expect(Math.abs(lowest), `sample ${step}`).toBeLessThan(GROUND_TOLERANCE);
    }
  });
});

describe('the tome', () => {
  const held = (name: string) =>
    sample(philosopher, name, (share) => {
      const socket = node(philosopher, 'socket_hand_r');
      const head = node(philosopher, 'socket_head').getWorldPosition(new Vector3());
      const points = tomePoints.map((point) => socket.localToWorld(point.clone()));
      const middle = points
        .reduce((sum, point) => sum.add(point), new Vector3())
        .divideScalar(points.length);
      return {
        share,
        middle,
        lowest: Math.min(...points.map(({ y }) => y)),
        toHead: Math.min(...points.map((point) => point.distanceTo(head))),
      };
    });

  it.each(CLIPS)('stays off the ground and away from its owner’s head: %s', (name) => {
    for (const { share, lowest, toHead } of held(name)) {
      expect(lowest, `height at ${share.toFixed(2)}`).toBeGreaterThan(0.05);
      expect(toHead, `distance at ${share.toFixed(2)}`).toBeGreaterThan(0.13);
    }
  });

  it('is raised behind the head, and lands in front between 0.4 and 0.6 of the clip', () => {
    const path = held('melee-tome');
    const drawn = path.reduce((best, each) => (each.middle.z < best.middle.z ? each : best));
    const landed = path.reduce((best, each) => (each.middle.z > best.middle.z ? each : best));
    expect(drawn.middle.y).toBeGreaterThan(1.2);
    expect(landed.middle.z - drawn.middle.z).toBeGreaterThan(0.9);
    expect(landed.share).toBeGreaterThan(0.4);
    expect(landed.share).toBeLessThan(0.6);
    expect(landed.share).toBeGreaterThan(drawn.share);
  });
});
