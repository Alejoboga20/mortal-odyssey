import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { ErrorBoundary } from './ErrorBoundary.tsx';

function Broken(): never {
  throw new Error('broken');
}

it('shows the fallback when a descendant throws', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  render(
    <ErrorBoundary fallback={<p>fallback</p>}>
      <Broken />
    </ErrorBoundary>,
  );
  expect(screen.getByText('fallback')).toBeInTheDocument();
});
