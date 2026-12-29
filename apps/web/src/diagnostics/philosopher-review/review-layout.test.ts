import { expect, it } from 'vitest';

import { committedAsset } from '../../test/fake-assets.ts';
import { CHARACTERS, CLIPS, ITEMS, SOLDIER, SOLDIER_EQUIPMENT, tileIds } from './review-layout.ts';

it('only names registered assets, and items for the socket that holds them', () => {
  for (const id of [SOLDIER, ...CHARACTERS, ...tileIds]) expect(committedAsset(id).id).toBe(id);
  for (const [socket, id] of Object.entries(SOLDIER_EQUIPMENT)) {
    expect(committedAsset(id).attachment).toBe(socket);
  }
  for (const id of ITEMS) {
    if (id !== 'none') expect(committedAsset(id).attachment).toBe('socket_hand_r');
  }
});

it('offers every clip of the characters', () => {
  for (const id of CHARACTERS) {
    const clips = committedAsset(id).runtime?.animations.map(({ name }) => name) ?? [];
    expect(clips.toSorted()).toEqual(CLIPS.toSorted());
  }
});
