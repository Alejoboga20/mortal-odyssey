import { createStore, type StoreApi } from 'zustand/vanilla';

import type { DisplayState, FullscreenState, Size, WindowKind } from './types.ts';

const STANDALONE_MODES = ['standalone', 'minimal-ui', 'window-controls-overlay'];
const DISPLAY_MODES = ['browser', 'fullscreen', ...STANDALONE_MODES];

const displayModeQuery = (mode: string) => window.matchMedia(`(display-mode: ${mode})`);

// Safari on iPhone lacks the property.
const isFullscreenAvailable = () => 'fullscreenEnabled' in document && document.fullscreenEnabled;

function readFullscreen(): FullscreenState {
  // Undefined, not null, in browsers without the API.
  if (document.fullscreenElement) return 'application';
  return displayModeQuery('fullscreen').matches ? 'browser' : 'off';
}

function readWindowKind(previous: WindowKind): WindowKind {
  if (STANDALONE_MODES.some((mode) => displayModeQuery(mode).matches)) return 'standalone';
  if (displayModeQuery('browser').matches) return 'browser';
  // Full screen can replace the window's own mode, but the window is still the same.
  return previous;
}

/**
 * Owns full screen and what is known about the window. The state always comes from the
 * browser, never from what was requested.
 */
export class DisplaySystem {
  readonly store: StoreApi<DisplayState> = createStore<DisplayState>()(() => ({
    windowKind: readWindowKind('unknown'),
    fullscreen: readFullscreen(),
    isFullscreenAvailable: isFullscreenAvailable(),
    fullscreenIssue: null,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    devicePixelRatio: window.devicePixelRatio,
    renderResolution: null,
  }));

  /** Follows the browser until the returned function is called. */
  start(): () => void {
    const listeners = new AbortController();
    const { signal } = listeners;
    document.addEventListener('fullscreenchange', this.#refresh, { signal });
    document.addEventListener('fullscreenerror', this.#onRejected, { signal });
    window.addEventListener('resize', this.#refresh, { signal });
    for (const mode of DISPLAY_MODES) {
      displayModeQuery(mode).addEventListener('change', this.#refresh, { signal });
    }
    this.#followPixelRatio(signal);
    this.#refresh();
    return () => {
      listeners.abort();
    };
  }

  /**
   * Makes the whole document full screen, so every layer of the application stays visible.
   * Call it because someone asked, never by itself.
   */
  async enterFullscreen(): Promise<void> {
    if (this.store.getState().fullscreen === 'application') return;
    if (!isFullscreenAvailable()) {
      this.store.setState({ fullscreenIssue: 'unsupported' });
      return;
    }
    // Asking anyway would only fail. Older browsers cannot tell, so they are asked.
    if ('userActivation' in navigator && !navigator.userActivation.isActive) {
      this.store.setState({ fullscreenIssue: 'needs-activation' });
      return;
    }
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      this.#onRejected();
    }
  }

  async exitFullscreen(): Promise<void> {
    if (this.store.getState().fullscreen === 'browser') {
      this.store.setState({ fullscreenIssue: 'browser-controlled' });
      return;
    }
    if (!document.fullscreenElement) return;
    try {
      await document.exitFullscreen();
    } catch {
      // It ended in the meantime. The state follows the browser either way.
      this.#refresh();
    }
  }

  toggleFullscreen(): Promise<void> {
    return this.store.getState().fullscreen === 'off'
      ? this.enterFullscreen()
      : this.exitFullscreen();
  }

  dismissFullscreenIssue(): void {
    this.store.setState({ fullscreenIssue: null });
  }

  /** For the rendering surface only. */
  reportRenderResolution(renderResolution: Size | null): void {
    this.store.setState({ renderResolution });
  }

  readonly #onRejected = () => {
    this.store.setState({ fullscreenIssue: 'rejected' });
  };

  readonly #refresh = () => {
    this.store.setState((previous) => {
      const fullscreen = readFullscreen();
      return {
        fullscreen,
        isFullscreenAvailable: isFullscreenAvailable(),
        windowKind: readWindowKind(previous.windowKind),
        // Any actual change answers the last request.
        fullscreenIssue: fullscreen === previous.fullscreen ? previous.fullscreenIssue : null,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        devicePixelRatio: window.devicePixelRatio,
      };
    });
  };

  /** Moving to another monitor may change the pixel ratio without a resize event. */
  #followPixelRatio(signal: AbortSignal): void {
    // The query only says that this ratio no longer applies, so each change needs a new one.
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        this.#refresh();
        this.#followPixelRatio(signal);
      },
      { signal, once: true },
    );
  }
}
