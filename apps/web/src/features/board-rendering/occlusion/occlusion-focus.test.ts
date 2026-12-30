import { expect, it } from 'vitest';

import { MAX_FOCUSES, OcclusionFocus, type OcclusionTarget } from './occlusion-focus.ts';

const target = (id: string, strength = 1): OcclusionTarget => ({
  id,
  position: { x: 0, y: 0, z: 0 },
  height: 1,
  radius: 0.5,
  strength,
});
const strengths = (focus: OcclusionFocus) =>
  Object.fromEntries(focus.active.map(({ id, strength }) => [id, strength]));

it('clears the view gradually, and closes it again', () => {
  const focus = new OcclusionFocus();
  focus.set([target('a')]);
  expect(strengths(focus)).toEqual({ a: 0 });
  focus.advance(0.1);
  expect(strengths(focus)['a']).toBeGreaterThan(0.3);
  expect(strengths(focus)['a']).toBeLessThan(0.7);
  focus.advance(2);
  expect(strengths(focus)['a']).toBeCloseTo(1);
  focus.set([]);
  focus.advance(0.1);
  expect(strengths(focus)['a']).toBeLessThan(0.7);
  focus.advance(2);
  expect(focus.active).toEqual([]);
});

it('does not depend on how the time is divided', () => {
  const [once, often] = [new OcclusionFocus(), new OcclusionFocus()];
  for (const focus of [once, often]) focus.set([target('a', 0.8)]);
  once.advance(0.2);
  for (let step = 0; step < 20; step += 1) often.advance(0.01);
  expect(strengths(often)['a']).toBeCloseTo(strengths(once)['a'] ?? 0);
});

it('never has more than the shader looks at, and leaves its targets alone', () => {
  const focus = new OcclusionFocus();
  const targets = Array.from({ length: MAX_FOCUSES + 3 }, (_, index) =>
    Object.freeze(target(String(index))),
  );
  focus.set(targets);
  focus.set(targets.toReversed());
  focus.advance(0.1);
  expect(focus.active).toHaveLength(MAX_FOCUSES);
});
