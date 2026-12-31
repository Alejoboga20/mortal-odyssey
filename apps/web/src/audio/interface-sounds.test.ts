import { afterEach, expect, it, vi } from 'vitest';

import { emitFeedback, FEEDBACK_CUES } from './feedback.ts';
import { startInterfaceSounds } from './interface-sounds.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

it('plays each cue once, even if several parts report the same event', () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const play = vi.fn();
  const stop = startInterfaceSounds(play);
  emitFeedback('navigate');
  emitFeedback('navigate');
  emitFeedback('open');
  expect(play.mock.calls).toEqual([['navigate'], ['open']]);
  now.mockReturnValue(1040);
  emitFeedback('navigate');
  expect(play).toHaveBeenCalledTimes(3);
  stop();
  emitFeedback('confirm');
  expect(play).toHaveBeenCalledTimes(3);
});

it('is silent where there is no audio', () => {
  const stop = startInterfaceSounds();
  expect(() => {
    FEEDBACK_CUES.forEach(emitFeedback);
  }).not.toThrow();
  stop();
});
