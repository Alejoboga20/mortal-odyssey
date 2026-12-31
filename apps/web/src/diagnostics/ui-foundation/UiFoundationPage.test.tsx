import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { useDisplayPreferences } from '../../display/index.ts';
import { inputSystem } from '../../input/index.ts';
import { usePresentationSettings } from '../../settings/presentation.ts';
import { renderGameUi } from '../../test/game-ui.ts';
import UiFoundationPage from './UiFoundationPage.tsx';

const choose = (section: string) => {
  fireEvent.click(screen.getByRole('tab', { name: section }));
};

afterEach(() => {
  useDisplayPreferences.getState().reset();
  usePresentationSettings.getState().reset();
  for (const slot of [1, 2, 3, 4] as const) inputSystem.unassignSlot(slot);
  window.history.replaceState(null, '', '/');
});

it.each([
  ['Foundations', 'Typography'],
  ['Controls', 'States of a button'],
  ['Party', 'Kallias'],
  ['Inventory', 'Details'],
  ['Story', 'The Sphinx of the pass'],
  ['Settlement', 'Ares'],
  ['Players', 'Decision of the group'],
  ['Settings', 'Motion and sound'],
])('shows the section %s', async (section, heading) => {
  await renderGameUi(<UiFoundationPage />);
  choose(section);
  expect(screen.getAllByRole('heading', { name: heading })[0]).toBeInTheDocument();
});

it('offers seats only while the players are shown', async () => {
  await renderGameUi(<UiFoundationPage />);
  const isJoiningEnabled = () => inputSystem.store.getState().isJoiningEnabled;
  expect(isJoiningEnabled()).toBe(false);
  choose('Players');
  expect(isJoiningEnabled()).toBe(true);
  choose('Settings');
  expect(isJoiningEnabled()).toBe(false);
});

it('changes the interface scale and the motion for the whole application', async () => {
  await renderGameUi(<UiFoundationPage />);
  choose('Settings');
  fireEvent.click(screen.getByRole('spinbutton', { name: 'Interface scale' }));
  fireEvent.click(screen.getByRole('spinbutton', { name: 'Motion' }));
  expect(useDisplayPreferences.getState().uiScale).toBe(1.25);
  expect(usePresentationSettings.getState().motion).toBe('reduced');
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Reset all settings' }));
  });
  expect(useDisplayPreferences.getState().uiScale).toBe(1);
});

it('goes back to the start page with B', async () => {
  window.history.replaceState(null, '', '/ui-foundation');
  const ui = await renderGameUi(<UiFoundationPage />);
  const pad = await ui.plug();
  await ui.press(pad, 'FACE_RIGHT');
  expect(window.location.pathname).toBe('/');
});
