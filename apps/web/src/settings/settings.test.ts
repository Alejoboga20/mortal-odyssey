import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isMotionReduced, presentationDuration, startMotionSettings } from './motion.ts';
import {
  DEFAULT_PRESENTATION,
  PRESENTATION_KEY,
  usePresentationSettings as store,
} from './presentation.ts';

beforeEach(() => {
  store.getState().reset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const system = (matches: boolean) => {
  const query = Object.assign(new EventTarget(), { matches });
  vi.stubGlobal('matchMedia', () => query);
  return query;
};

describe('presentation settings', () => {
  it('keep what is valid of something stored', async () => {
    const state = { motion: 'wild', animationSpeed: 2, masterVolume: 7, effectsVolume: 0 };
    localStorage.setItem(PRESENTATION_KEY, JSON.stringify({ state, version: 1 }));
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({
      ...DEFAULT_PRESENTATION,
      animationSpeed: 2,
      effectsVolume: 0,
    });
  });

  it('follow the operating system until someone chooses', () => {
    system(true);
    expect(isMotionReduced()).toBe(true);
    store.getState().update({ motion: 'full' });
    expect(isMotionReduced()).toBe(false);
    system(false);
    store.getState().update({ motion: 'reduced' });
    expect(isMotionReduced()).toBe(true);
    expect(presentationDuration(900)).toBe(0);
  });

  it('reach the styles, also when the operating system changes', () => {
    const query = system(false);
    const root = document.documentElement;
    const scale = () => root.style.getPropertyValue('--motion-scale');
    const stop = startMotionSettings();
    expect([root.dataset['motion'], scale()]).toEqual(['full', '1']);
    store.getState().update({ animationSpeed: 2 });
    expect(scale()).toBe('0.5');
    query.matches = true;
    query.dispatchEvent(new Event('change'));
    expect([root.dataset['motion'], scale()]).toEqual(['reduced', '0']);
    stop();
    store.getState().update({ motion: 'full' });
    expect(root.dataset['motion']).toBe('reduced');
  });
});
