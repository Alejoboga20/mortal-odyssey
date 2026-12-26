import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_PREFERENCES, PREFERENCES_KEY, useDisplayPreferences } from './preferences.ts';

const store = useDisplayPreferences;
const save = (state: unknown, version = 1) => {
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ state, version }));
};
const saved = () => JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '{}') as unknown;

beforeEach(() => {
  store.getState().reset();
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('display preferences', () => {
  it('has defaults', () => {
    expect(DEFAULT_PREFERENCES).toEqual({ quality: 'medium', renderScale: 1, uiScale: 1 });
    expect(store.getState()).toMatchObject(DEFAULT_PREFERENCES);
  });

  it('saves choices only, and restores them', async () => {
    store.getState().update({ quality: 'high', renderScale: 0.75 });
    const expected = { quality: 'high', renderScale: 0.75, uiScale: 1 };
    expect(saved()).toEqual({ state: expected, version: 1 });

    save({ quality: 'low', renderScale: 0.5, uiScale: 1.5 });
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({ quality: 'low', renderScale: 0.5, uiScale: 1.5 });
  });

  it('replaces invalid values and keeps the valid ones, from any version', async () => {
    save({ quality: 'ultra', renderScale: 4, uiScale: 1.25, fullscreen: true }, 7);
    await store.persist.rehydrate();
    expect(store.getState()).toMatchObject({ quality: 'medium', renderScale: 1, uiScale: 1.25 });
    expect(store.getState()).not.toHaveProperty('fullscreen');
  });

  it.each(['{not json', 'null', '42', '"text"', '{"state":null,"version":1}', '[]'])(
    'starts with defaults when %s is stored',
    async (content) => {
      localStorage.setItem(PREFERENCES_KEY, content);
      await store.persist.rehydrate();
      expect(store.getState()).toMatchObject(DEFAULT_PREFERENCES);
      store.getState().update({ quality: 'low' });
      expect(store.getState().quality).toBe('low');
    },
  );

  it('resets', () => {
    store.getState().update({ quality: 'low', uiScale: 2 });
    store.getState().reset();
    expect(store.getState()).toMatchObject(DEFAULT_PREFERENCES);
    expect(saved()).toEqual({ state: DEFAULT_PREFERENCES, version: 1 });
  });

  it('works without storage', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const denied = () => {
      throw new DOMException('Denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    await store.persist.rehydrate();
    store.getState().update({ quality: 'high' });
    expect(store.getState().quality).toBe('high');
  });
});
