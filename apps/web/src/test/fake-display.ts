import { vi } from 'vitest';

/** Replaces what jsdom lacks: media queries and the Fullscreen API. */
export function installFakeDisplay({ isSupported = true, isActivated = true } = {}) {
  const queries = new Map<string, EventTarget & { matches: boolean }>();
  let displayMode = 'browser';
  let element: Element | null = null;

  const query = (media: string) => {
    const existing = queries.get(media);
    if (existing) return existing;
    const created = Object.defineProperty(new EventTarget(), 'matches', {
      get: () => media === `(display-mode: ${displayMode})`,
    }) as EventTarget & { matches: boolean };
    queries.set(media, created);
    return created;
  };

  const setElement = (next: Element | null) => {
    element = next;
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  const request = vi.fn(() => {
    setElement(document.documentElement);
    return Promise.resolve();
  });
  const exit = vi.fn(() => {
    setElement(null);
    return Promise.resolve();
  });

  const activation = { isActive: isActivated, hasBeenActive: isActivated };
  Object.assign(window, { matchMedia: query });
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: activation });
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: isSupported });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => element });
  document.documentElement.requestFullscreen = request;
  document.exitFullscreen = exit;

  return {
    request,
    exit,
    activation,
    /** As when someone presses Escape. */
    leaveFullscreen() {
      setElement(null);
    },
    setDisplayMode(mode: string) {
      displayMode = mode;
      for (const [media, target] of queries) {
        if (media.startsWith('(display-mode')) target.dispatchEvent(new Event('change'));
      }
    },
    setPixelRatio(ratio: number) {
      const previous = query(`(resolution: ${window.devicePixelRatio}dppx)`);
      vi.stubGlobal('devicePixelRatio', ratio);
      previous.dispatchEvent(new Event('change'));
    },
  };
}
