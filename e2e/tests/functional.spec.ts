import type { WebSocketRoute } from '@playwright/test';

import { expect, test } from './fixtures.js';

test('shows every service as connected', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mortal Odyssey' })).toBeVisible();
  for (const [name, value] of [
    ['Frontend', 'up'],
    ['Backend', 'up'],
    ['Database', 'up'],
    ['WebSocket', 'connected'],
  ] as const) {
    await expect(page.getByRole('status', { name })).toHaveText(value);
  }
});

test('completes a WebSocket ping', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Send ping' }).click();
  await expect(page.getByRole('status', { name: 'Ping result' })).toHaveText(
    /^Pong received in \d+ ms$/,
  );
});

test('reconnects after the connection drops', async ({ page }) => {
  const connections: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/socket\.io\//, (route) => {
    route.connectToServer();
    connections.push(route);
  });
  await page.goto('/');
  const status = page.getByRole('status', { name: 'WebSocket' });
  await expect(status).toHaveText('connected');
  await expect.poll(() => connections.length).toBeGreaterThan(0);
  // Let the upgrade from HTTP polling finish; before that, closing it is harmless.
  await page.waitForTimeout(500);

  await Promise.all([
    expect(status).toHaveText('reconnecting'),
    ...connections.map((connection) => connection.close()),
  ]);
  await expect(status).toHaveText('connected');
});

test('reports an unreachable backend', async ({ page }) => {
  await page.route('**/api/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Backend' })).toHaveText('down');
  await expect(page.getByRole('status', { name: 'Database' })).toHaveText('unknown');
});
