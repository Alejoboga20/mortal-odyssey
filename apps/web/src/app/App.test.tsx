import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { installFakeInput } from '../test/fake-gamepad.ts';
import { App } from './App.tsx';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('App', () => {
  it('shows the controllers page at its address', async () => {
    installFakeInput();
    window.history.replaceState(null, '', '/controllers');
    render(<App />);
    expect(await screen.findByRole('status', { name: 'Connected controllers' })).toHaveTextContent(
      '0 / 4',
    );
  });
});
