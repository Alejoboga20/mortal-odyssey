import { useState } from 'react';

import {
  ActionBar,
  CharacterCard,
  HudLayout,
  Panel,
  PartyStrip,
  StatusIndicator,
} from '../../game-ui/index.ts';
import { ACTIONS, CHARACTERS } from './fixtures.ts';

export function PartySection({ onNews }: { onNews: (text: string) => void }) {
  const [inspected, setInspected] = useState(CHARACTERS[0]);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title="Party">
          <PartyStrip
            characters={CHARACTERS}
            activeId="character-1"
            onInspect={(id) => {
              setInspected(CHARACTERS.find((character) => character.id === id));
            }}
          />
        </Panel>
        {inspected && (
          <CharacterCard character={inspected} isActive={inspected.id === 'character-1'} />
        )}
      </div>
      <section
        aria-label="Placement of a HUD"
        className="relative h-144 overflow-hidden rounded-panel border border-line bg-linear-to-b from-[#6f7f6a] to-[#3f4a3d]"
      >
        <HudLayout
          topLeft={<Panel className="gap-1! p-4! type-hud">Round 4 · Pine coast</Panel>}
          topRight={
            <Panel className="gap-1! p-4! type-hud">
              <span className="text-content-muted">Main objective</span>
              Gather timber for the port
            </Panel>
          }
          bottomLeft={
            CHARACTERS[0] && (
              <CharacterCard character={{ ...CHARACTERS[0], statuses: [] }} isActive />
            )
          }
          bottomRight={
            <>
              <StatusIndicator label="In range" kind="neutral" />
              <Panel className="p-3!">
                <ActionBar
                  label="Actions"
                  actions={ACTIONS}
                  onAction={(id) => {
                    onNews(`Pressed “${id}”. No rule is behind it`);
                  }}
                />
              </Panel>
            </>
          }
        />
      </section>
    </div>
  );
}
