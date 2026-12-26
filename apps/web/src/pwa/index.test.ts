import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkForUpdate, promptInstallation, startPwa, usePwaStore } from './index.ts';

const page = (script: string) =>
  `<!doctype html><link rel="stylesheet" href="/assets/a.css" /><script type="module" src="${script}"></script>`;

let stop: () => void;

beforeEach(() => {
  usePwaStore.setState({ installation: 'unknown', isUpdateAvailable: false });
  document.head.innerHTML =
    '<link rel="stylesheet" href="/assets/a.css" /><script type="module" src="/assets/index-1.js"></script>';
  stop = startPwa({ checksForUpdates: true });
});
afterEach(() => {
  stop();
  document.head.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('installation', () => {
  it('keeps the offer of the browser until it is used', async () => {
    await promptInstallation();
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(() => Promise.resolve()),
    });
    window.dispatchEvent(offer);
    expect(offer.defaultPrevented).toBe(true);
    expect(usePwaStore.getState().installation).toBe('available');

    await promptInstallation();
    await promptInstallation();
    expect(offer.prompt).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event('appinstalled'));
    expect(usePwaStore.getState().installation).toBe('installed');
  });

  it('removes its listeners', () => {
    stop();
    window.dispatchEvent(new Event('appinstalled'));
    expect(usePwaStore.getState().installation).toBe('unknown');
  });
});

describe('updates', () => {
  const serve = (respond: () => Promise<Response>) => {
    const fetchMock = vi.fn(respond);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };
  const isUpdateAvailable = () => usePwaStore.getState().isUpdateAvailable;

  it('compares the built files with those of the server', async () => {
    const fetchMock = serve(() => Promise.resolve(new Response(page('/assets/index-1.js'))));
    await checkForUpdate();
    expect(fetchMock).toHaveBeenCalledWith('/', { cache: 'no-store' });
    expect(isUpdateAvailable()).toBe(false);

    serve(() => Promise.resolve(new Response(page('/assets/index-2.js'))));
    await checkForUpdate();
    expect(isUpdateAvailable()).toBe(true);
  });

  it('ignores errors', async () => {
    serve(() => Promise.reject(new TypeError('Failed to fetch')));
    await checkForUpdate();
    serve(() => Promise.resolve(new Response(page('/x.js'), { status: 502 })));
    await checkForUpdate();
    expect(isUpdateAvailable()).toBe(false);
  });

  it('checks when the window is used again, and never during development', async () => {
    const fetchMock = serve(() => Promise.resolve(new Response(page('/assets/index-2.js'))));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(isUpdateAvailable()).toBe(true);
    });
    stop();
    stop = startPwa({ checksForUpdates: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
