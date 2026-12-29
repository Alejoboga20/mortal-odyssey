import { hexKey } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { committedAsset } from '../../test/fake-assets.ts';
import {
  AXE,
  CLIPS,
  MINOTAUR,
  NEIGHBOURS,
  reviewAssetIds,
  SCENES,
  SOLDIER_EQUIPMENT,
} from './creature-review-layout.ts';

it('only names registered assets, clips and sockets', () => {
  for (const id of reviewAssetIds) expect(committedAsset(id).id).toBe(id);
  const minotaur = committedAsset(MINOTAUR);
  expect(minotaur.runtime?.animations.map(({ name }) => name).toSorted()).toEqual(CLIPS.toSorted());
  expect(minotaur.equipment).toEqual([{ socket: 'socket_hand_r', asset: AXE }]);
  for (const [socket, id] of Object.entries(SOLDIER_EQUIPMENT)) {
    expect(committedAsset(id).attachment).toBe(socket);
  }
});

it('never puts a soldier on the tile of the Minotaur, or two on the same', () => {
  expect(new Set(NEIGHBOURS.map(hexKey)).size).toBe(6);
  for (const { soldiers } of Object.values(SCENES)) {
    const keys = soldiers.map(({ coordinate }) => hexKey(coordinate));
    expect(keys).not.toContain(hexKey({ q: 0, r: 0 }));
    expect(new Set(keys).size).toBe(keys.length);
  }
});
