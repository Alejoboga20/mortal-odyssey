import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createRealtimeSocket } from '../../services/realtime.ts';
import { createFakeSocket } from '../../test/fake-socket.ts';
import DiagnosticsPage from './DiagnosticsPage.tsx';

vi.mock(import('../../services/realtime.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  createRealtimeSocket: vi.fn(),
}));

const timestamp = '2026-01-01T00:00:00.000Z';

function mockBackend(database: 'up' | 'down') {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/ready')
          ? Response.json(
              {
                status: database === 'up' ? 'ready' : 'not_ready',
                timestamp,
                dependencies: { database },
              },
              { status: database === 'up' ? 200 : 503 },
            )
          : Response.json({ status: 'ok', timestamp }),
      ),
    ),
  );
}

const status = (name: string) => screen.getByRole('status', { name });

describe('DiagnosticsPage', () => {
  let fake: ReturnType<typeof createFakeSocket>;

  beforeEach(() => {
    fake = createFakeSocket();
    vi.mocked(createRealtimeSocket).mockReturnValue(fake.socket);
    mockBackend('up');
  });

  it('shows the project name and a healthy backend', async () => {
    render(<DiagnosticsPage />);
    expect(screen.getByRole('heading', { name: 'Mortal Odyssey' })).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(status('Backend')).toHaveTextContent('up');
      expect(status('Database')).toHaveTextContent('up');
    });
  });

  it('tells an unavailable database from an unreachable backend', async () => {
    mockBackend('down');
    const { unmount } = render(<DiagnosticsPage />);
    await vi.waitFor(() => {
      expect(status('Database')).toHaveTextContent('down');
    });
    expect(status('Backend')).toHaveTextContent('up');
    unmount();

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(<DiagnosticsPage />);
    await vi.waitFor(() => {
      expect(status('Backend')).toHaveTextContent('down');
    });
    expect(status('Database')).toHaveTextContent('unknown');
  });

  it('follows the WebSocket status and only allows pings while connected', () => {
    render(<DiagnosticsPage />);
    const button = screen.getByRole('button', { name: 'Send ping' });
    expect(button).toBeDisabled();

    act(() => {
      fake.receive('connect');
    });
    expect(status('WebSocket')).toHaveTextContent('connected');
    expect(button).toBeEnabled();

    act(() => {
      fake.receive('disconnect', 'transport close');
    });
    expect(status('WebSocket')).toHaveTextContent('reconnecting');
    expect(button).toBeDisabled();
  });

  it('explains missing WebGL support instead of failing', () => {
    render(<DiagnosticsPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('does not provide WebGL 2');
  });

  it('toggles state held in Zustand', () => {
    render(<DiagnosticsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Pause rotation' }));
    expect(screen.getByRole('button', { name: 'Resume rotation' })).toBeInTheDocument();
  });

  it('lists the shared packages', () => {
    render(<DiagnosticsPage />);
    expect(status('Shared packages')).toHaveTextContent(
      '@mortal-odyssey/game-core, @mortal-odyssey/game-content',
    );
  });
});
