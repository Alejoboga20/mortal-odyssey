import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { displaySystem, useDisplayPreferences } from '../display/index.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS } from '../input/index.ts';
import { usePwaStore } from '../pwa/index.ts';
import { createRealtimeSocket } from '../services/realtime.ts';
import { installFakeDisplay } from '../test/fake-display.ts';
import { createFakeGamepad, installFakeInput } from '../test/fake-gamepad.ts';
import { createFakeSocket } from '../test/fake-socket.ts';
import { App } from './App.tsx';

vi.mock(import('../services/realtime.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  createRealtimeSocket: vi.fn(),
}));

let input: ReturnType<typeof installFakeInput>;
let display: ReturnType<typeof installFakeDisplay>;

// The first import of a page compiles everything it uses, which can take longer than a query waits.
beforeAll(async () => {
  await Promise.all([
    import('../components/controllers/ControllersPage.tsx'),
    import('../components/diagnostics/DiagnosticsPage.tsx'),
  ]);
}, 60_000);
beforeEach(() => {
  input = installFakeInput();
  display = installFakeDisplay();
  vi.stubGlobal('isSecureContext', true);
  vi.mocked(createRealtimeSocket).mockReturnValue(createFakeSocket().socket);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
});
afterEach(() => {
  window.history.replaceState(null, '', '/');
  usePwaStore.setState({ installation: 'unknown', isUpdateAvailable: false });
  useDisplayPreferences.getState().reset();
  displaySystem.dismissFullscreenIssue();
  for (const slot of LOCAL_PLAYER_SLOTS) inputSystem.unassignSlot(slot);
  vi.unstubAllGlobals();
});

const status = (name: string) => screen.getByRole('status', { name });
const frame = () => {
  act(() => {
    input.frame();
  });
};

async function show(path: string, heading: string) {
  window.history.replaceState(null, '', path);
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await screen.findByText(heading);
}
const showControllers = () => show('/controllers', 'Connected controllers');
const showDiagnostics = () => show('/', 'Technical diagnostics (development only)');

function plug() {
  const fake = createFakeGamepad(0);
  act(() => {
    input.plug(fake);
  });
  return fake;
}

describe('App', () => {
  it('shows the controllers page at its address', async () => {
    await showControllers();
    expect(status('Connected controllers')).toHaveTextContent('0 / 4');
  });

  it('keeps assignments, the loop and the shell across full screen and pages', async () => {
    await showControllers();
    const fake = plug();
    fake.held.FACE_BOTTOM = 1;
    frame();
    fake.held = { FACE_RIGHT: 1 };
    frame();
    expect(inputSystem.player(1).isActive('CANCEL')).toBe(true);
    const { assignments } = inputSystem.store.getState();
    const button = screen.getByRole('button', { name: 'Toggle fullscreen' });

    fireEvent.click(button);
    await vi.waitFor(() => {
      expect(button).toHaveAttribute('aria-pressed', 'true');
    });
    // Nothing stays pressed because of the change.
    expect(inputSystem.player(1).isActive('CANCEL')).toBe(false);
    act(() => {
      display.leaveFullscreen();
    });
    expect(button).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('link', { name: 'Start page' }));
    await screen.findByText('Technical diagnostics (development only)');
    frame();
    expect(inputSystem.store.getState().assignments).toBe(assignments);
    expect(input.frames.size).toBe(1);
    expect(button).toBeInTheDocument();
  });

  it('toggles full screen from the keyboard', async () => {
    await showControllers();
    frame();
    fireEvent.keyDown(document.body, { code: 'KeyV' });
    frame();
    expect(display.request).toHaveBeenCalledOnce();
  });

  it('asks for a click when a controller requests full screen', async () => {
    display.activation.isActive = false;
    await showControllers();
    const fake = plug();
    fake.held.RIGHT_STICK_PRESS = 1;
    frame();
    expect(screen.getByRole('alert')).toHaveTextContent('A controller button does not count');
    expect(display.request).not.toHaveBeenCalled();

    fake.held = { FACE_RIGHT: 1 };
    frame();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fake.held = { RIGHT_STICK_PRESS: 1 };
    frame();
    display.activation.isActive = true;
    fireEvent.click(screen.getByRole('button', { name: 'Go fullscreen' }));
    await vi.waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(display.request).toHaveBeenCalledOnce();
  });

  it('keeps working where full screen is unsupported', async () => {
    display = installFakeDisplay({ isSupported: false });
    await showControllers();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle fullscreen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('does not allow full screen');
    expect(display.request).not.toHaveBeenCalled();
  });

  it('shows and changes display settings, and explains missing WebGL', async () => {
    await showDiagnostics();
    expect(screen.getByRole('alert')).toHaveTextContent('does not provide WebGL 2');
    expect(status('Window')).toHaveTextContent('browser');
    expect(status('Fullscreen support')).toHaveTextContent('available');
    expect(status('Rendering resolution')).toHaveTextContent('none');

    const quality = screen.getByRole('combobox', { name: 'Graphics quality' });
    const interfaceScale = screen.getByRole('combobox', { name: 'Interface scale' });
    fireEvent.change(quality, { target: { value: 'low' } });
    fireEvent.change(interfaceScale, { target: { value: '1.5' } });
    expect(useDisplayPreferences.getState()).toMatchObject({ quality: 'low', uiScale: 1.5 });
    expect(document.documentElement.style.getPropertyValue('--ui-scale')).toBe('1.5');

    fireEvent.click(screen.getByRole('button', { name: 'Reset display preferences' }));
    expect(quality).toHaveValue('medium');
  });

  it('offers a new version without forcing it', async () => {
    await showControllers();
    act(() => {
      usePwaStore.setState({ isUpdateAvailable: true });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('A new version is available');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
