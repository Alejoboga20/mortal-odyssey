import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installFakeDisplay } from '../test/fake-display.ts';
import { DisplaySystem } from './display-system.ts';

let browser: ReturnType<typeof installFakeDisplay>;
let system: DisplaySystem;
let stop: () => void;

function begin(options?: Parameters<typeof installFakeDisplay>[0]) {
  browser = installFakeDisplay(options);
  system = new DisplaySystem();
  stop = system.start();
}
const state = () => system.store.getState();

beforeEach(() => {
  begin();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

describe('full screen', () => {
  it('covers the whole document and follows the browser', async () => {
    expect(state()).toMatchObject({ isFullscreenAvailable: true, fullscreen: 'off' });
    await system.enterFullscreen();
    expect(browser.request.mock.contexts).toEqual([document.documentElement]);
    expect(state().fullscreen).toBe('application');
    await system.exitFullscreen();
    expect(state().fullscreen).toBe('off');
  });

  it('notices when someone leaves with Escape', async () => {
    await system.toggleFullscreen();
    browser.leaveFullscreen();
    expect(state().fullscreen).toBe('off');
    await system.toggleFullscreen();
    expect(state().fullscreen).toBe('application');
  });

  it('does not trust a request that changed nothing', async () => {
    browser.request.mockResolvedValue();
    await system.enterFullscreen();
    expect(state().fullscreen).toBe('off');
  });

  it('asks for a click instead of making a request that must fail', async () => {
    browser.activation.isActive = false;
    await system.enterFullscreen();
    expect(browser.request).not.toHaveBeenCalled();
    expect(state().fullscreenIssue).toBe('needs-activation');

    browser.activation.isActive = true;
    await system.enterFullscreen();
    expect(state()).toMatchObject({ fullscreen: 'application', fullscreenIssue: null });
  });

  it('reports a refusal, whether by promise or by event, until dismissed', async () => {
    browser.request.mockRejectedValue(new TypeError('Permissions check failed'));
    await system.enterFullscreen();
    expect(state()).toMatchObject({ fullscreen: 'off', fullscreenIssue: 'rejected' });
    system.dismissFullscreenIssue();
    expect(state().fullscreenIssue).toBeNull();
    document.dispatchEvent(new Event('fullscreenerror'));
    expect(state().fullscreenIssue).toBe('rejected');
  });

  it('survives a refused exit', async () => {
    await system.enterFullscreen();
    browser.exit.mockRejectedValue(new TypeError('Not in fullscreen mode'));
    await system.exitFullscreen();
    expect(state().fullscreen).toBe('application');
  });

  it('explains missing support without a request', async () => {
    stop();
    begin({ isSupported: false });
    await system.enterFullscreen();
    expect(state()).toMatchObject({
      isFullscreenAvailable: false,
      fullscreenIssue: 'unsupported',
    });
    expect(browser.request).not.toHaveBeenCalled();
  });

  it('tells full screen started by the browser apart', async () => {
    browser.setDisplayMode('fullscreen');
    expect(state().fullscreen).toBe('browser');
    await system.toggleFullscreen();
    expect(state().fullscreenIssue).toBe('browser-controlled');
    expect(browser.exit).not.toHaveBeenCalled();
    browser.setDisplayMode('browser');
    expect(state()).toMatchObject({ fullscreen: 'off', fullscreenIssue: null });
  });

  it('stops following the browser', async () => {
    stop();
    await system.enterFullscreen();
    browser.setDisplayMode('standalone');
    expect(state()).toMatchObject({ fullscreen: 'off', windowKind: 'browser' });
  });
});

describe('window', () => {
  it('stays standalone while full screen hides its display mode', () => {
    browser.setDisplayMode('standalone');
    expect(state().windowKind).toBe('standalone');
    browser.setDisplayMode('fullscreen');
    expect(state()).toMatchObject({ windowKind: 'standalone', fullscreen: 'browser' });
    browser.setDisplayMode('browser');
    expect(state().windowKind).toBe('browser');
  });

  it('follows the size and every change of pixel ratio', () => {
    vi.stubGlobal('innerWidth', 1920);
    vi.stubGlobal('innerHeight', 1080);
    window.dispatchEvent(new Event('resize'));
    expect(state().viewport).toEqual({ width: 1920, height: 1080 });
    browser.setPixelRatio(2);
    expect(state().devicePixelRatio).toBe(2);
    browser.setPixelRatio(1.5);
    expect(state().devicePixelRatio).toBe(1.5);
  });
});
