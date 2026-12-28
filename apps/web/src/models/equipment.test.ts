import { AnimationMixer, Object3D, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { assetUrl } from '../services/asset-library.ts';
import { committedAsset, stubAssetFiles } from '../test/fake-assets.ts';
import { attachToSocket } from './equipment.ts';
import { loadModel } from './load-model.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});
const load = (id: string) => {
  stubAssetFiles();
  return loadModel(assetUrl(committedAsset(id).runtimePath), new AbortController().signal);
};

describe('attachToSocket', () => {
  it('keeps items in the hand during every clip, and takes them off again', async () => {
    const soldier = await load('character-soldier');
    const xiphos = await load('weapon-bronze-xiphos');
    const detach = attachToSocket(soldier.scene, 'socket_hand_r', xiphos.scene);
    const hand = soldier.scene.getObjectByName('hand_r');
    const mixer = new AnimationMixer(soldier.scene);

    expect(soldier.clips.map(({ name }) => name).toSorted()).toEqual([
      'idle',
      'melee-attack',
      'melee-thrust',
      'walk',
    ]);
    const place = (object?: Object3D) => object?.getWorldPosition(new Vector3()) ?? new Vector3();
    for (const clip of soldier.clips) {
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      const places: Vector3[] = [];
      for (let step = 0; step < 8; step += 1) {
        mixer.setTime((clip.duration * step) / 8);
        soldier.scene.updateMatrixWorld(true);
        places.push(place(xiphos.scene));
        expect(place(xiphos.scene).distanceTo(place(hand))).toBeLessThan(0.15);
      }
      const moved = Math.max(...places.map((each) => each.distanceTo(places[0] ?? each)));
      expect(moved, clip.name).toBeGreaterThan(clip.name === 'idle' ? 0.003 : 0.1);
    }
    detach();
    expect(xiphos.scene.parent).toBeNull();
  });

  it('accepts another weapon in the same socket', async () => {
    const soldier = await load('character-soldier');
    const [xiphos, spear] = [
      await load('weapon-bronze-xiphos'),
      await load('weapon-hoplite-spear'),
    ];
    attachToSocket(soldier.scene, 'socket_hand_r', xiphos.scene)();
    attachToSocket(soldier.scene, 'socket_hand_r', spear.scene);
    expect(soldier.scene.getObjectByName('socket_hand_r')?.children).toEqual([spear.scene]);
  });

  it('explains a missing socket', () => {
    expect(() => attachToSocket(new Object3D(), 'socket_tail', new Object3D())).toThrow(
      'no "socket_tail"',
    );
  });
});
