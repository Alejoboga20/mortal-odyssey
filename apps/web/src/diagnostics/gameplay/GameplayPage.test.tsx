import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { ApplicationShell } from '../../app/shell/ApplicationShell.tsx';
import { useDisplayPreferences } from '../../display/index.ts';
import { installFakeDisplay } from '../../test/fake-display.ts';
import { installFakeInput } from '../../test/fake-gamepad.ts';
import { useGameplayStore } from './gameplay-store.ts';
import GameplayPage from './GameplayPage.tsx';
import { viewScene } from './scene-view.ts';

const initialState = useGameplayStore.getInitialState();
const store = () => useGameplayStore.getState();
const status = (name: string) => screen.getByRole('status', { name });
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};

beforeEach(() => {
  installFakeInput();
  installFakeDisplay();
  useDisplayPreferences.getState().reset();
  useGameplayStore.setState(initialState, true);
});

const show = () =>
  render(
    <StrictMode>
      <ApplicationShell>
        <GameplayPage />
      </ApplicationShell>
    </StrictMode>,
  );

describe('the page', () => {
  it('sends commands and shows what became of them', () => {
    show();
    expect(status('Phase').textContent).toBe('Between rounds');
    press('Begin round');
    press('Start turn');
    expect(status('Revision').textContent).toBe('2');
    expect(status('Turn of').textContent).toBe('Daidala');

    press('Begin round');
    expect(screen.getByRole('alert').textContent).toContain('nothing changed');
    expect(status('Revision').textContent).toBe('2');
  });

  it('tells whoever is too far from an encounter where to go', () => {
    show();
    press('Pass until the next turn of Daidala');
    const inscription = within(screen.getByRole('article', { name: 'The worn inscription' }));
    const read = inscription.getByRole('button', { name: /^Read the inscription/ });
    expect(read.parentElement?.textContent).toContain('too far, go to q 0, r 1');
    fireEvent.click(read);
    expect(screen.getByRole('alert').textContent).toContain('too far, go to q 0, r 1');
  });

  it('refuses a command that is repeated with its old revision', () => {
    show();
    press('Begin round');
    press('Repeat last command');
    expect(screen.getByRole('alert').textContent).toContain('Stale command');
  });

  it('asks every player, and counts people and not characters', () => {
    show();
    press('Pass until the next turn of Daidala');
    fireEvent.change(screen.getByRole('combobox', { name: 'Plan' }), {
      target: {
        value: screen.getByRole<HTMLOptionElement>('option', { name: 'Temple of Zeus, acropolis' })
          .value,
      },
    });
    press('Propose Temple of Zeus');
    const votes = within(screen.getByRole('region', { name: 'Collective approval' }));
    expect(votes.getByRole('status', { name: 'Majority' }).textContent).toBe('1 of 2');
    fireEvent.click(votes.getByRole('button', { name: 'Player 2 approves' }));
    expect(votes.getByRole('status', { name: 'Majority' }).textContent).toBe('2 of 2');
  });

  it('keeps the shortcuts of the host apart from commands', () => {
    show();
    const shortcuts = within(screen.getByRole('region', { name: 'Diagnostic shortcuts' }));
    fireEvent.click(shortcuts.getByRole('button', { name: 'Harm by 10' }));
    expect(store().steps).toMatchObject([{ kind: 'directive' }]);
    expect(screen.getByRole('button', { name: /^Daidala/ }).textContent).toContain('10/20');
  });
});

describe('the store', () => {
  it('restores and replays the same campaign', () => {
    store().passUntil('character-3');
    store().saveCampaign();
    const saved = store().campaign.session.revision;
    store().passUntil('character-3');
    store().restoreCampaign();
    expect(store().campaign.session.revision).toBe(saved);
    expect(store().check).toBe('Restored: identical to the saved campaign');
    store().replay();
    expect(store().check).toContain('identical');
  });

  it('begins again with another number of players', () => {
    act(() => {
      store().restart({ seed: 'other', players: 4 });
    });
    const { ownership } = store().campaign.session;
    expect(ownership.playerIds).toHaveLength(4);
    expect(store().steps).toEqual([]);
  });
});

describe('the scene', () => {
  it('shows the four characters on known tiles only', () => {
    const { campaign, characterId } = store();
    const { figures, tiles, reachable, context } = viewScene(campaign, characterId);
    expect(context).toBe('exploration');
    expect(figures).toHaveLength(4);
    expect(figures.filter(({ kind }) => kind === 'selected')).toHaveLength(1);
    expect(tiles.length).toBeLessThan(campaign.session.board.tiles.size);
    expect(reachable).toEqual([]);
  });
});
