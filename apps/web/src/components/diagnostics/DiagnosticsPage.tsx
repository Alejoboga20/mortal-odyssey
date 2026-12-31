import { GAME_CONTENT_PACKAGE } from '@mortal-odyssey/game-content';
import { GAME_CORE_PACKAGE } from '@mortal-odyssey/game-core';

import { useState } from 'react';

import { isAudioSupported } from '../../audio/audio-support.ts';
import { useHealth } from '../../hooks/use-health.ts';
import { useRealtime } from '../../hooks/use-realtime.ts';
import { useConnectionStore } from '../../stores/connection-store.ts';
import { useDiagnosticsStore } from '../../stores/diagnostics-store.ts';
import { Button } from '../ui/button.tsx';
import { PageLink } from '../PageLink.tsx';
import { StatusRow } from '../StatusRow.tsx';
import { DisplayPanel } from './DisplayPanel.tsx';
import { PingTest } from './PingTest.tsx';

/**
 * Development-only page that verifies the technology stack, over the diagnostic scene. Not
 * part of the game's UI.
 */
export default function DiagnosticsPage() {
  const health = useHealth();
  const socket = useRealtime();
  const realtimeStatus = useConnectionStore((state) => state.status);
  const { isRotating, toggleRotation } = useDiagnosticsStore();
  const [isOpen, setIsOpen] = useState(true);

  const toggle = (
    <Button
      variant="outline"
      className="self-start"
      onClick={() => {
        setIsOpen(!isOpen);
      }}
    >
      {isOpen ? 'Hide panel' : 'Show panel'}
    </Button>
  );
  if (!isOpen) return <main className="absolute top-3 left-3">{toggle}</main>;

  return (
    <main className="flex h-full w-full max-w-md flex-col gap-6 overflow-auto overscroll-none bg-background/90 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-medium">Mortal Odyssey</h1>
        <p className="text-sm text-muted-foreground">Technical diagnostics (development only)</p>
        <PageLink to="/controllers">Controllers</PageLink>
        <PageLink to="/asset-studio">Asset Studio</PageLink>
        <PageLink to="/board-sandbox">Board Sandbox</PageLink>
        <PageLink to="/ui-foundation">UI Foundation</PageLink>
        <PageLink to="/gameplay-sandbox">Gameplay Sandbox</PageLink>
        <PageLink to="/golden-scene">Golden Scene</PageLink>
        <PageLink to="/art-review">Art review</PageLink>
        <PageLink to="/forest-review">Forest review</PageLink>
        <PageLink to="/philosopher-review">Philosopher review</PageLink>
        <PageLink to="/temple-review">Temple review</PageLink>
        <PageLink to="/creature-review">Creature review</PageLink>
      </header>

      <div className="flex gap-2">
        {toggle}
        <Button variant="outline" onClick={toggleRotation}>
          {isRotating ? 'Pause rotation' : 'Resume rotation'}
        </Button>
      </div>

      <section aria-label="Status">
        <StatusRow label="Frontend" value="up" />
        <StatusRow label="Backend" value={health.backend} />
        <StatusRow label="Database" value={health.database} />
        <StatusRow label="WebSocket" value={realtimeStatus} />
        <StatusRow label="Audio" value={isAudioSupported() ? 'supported' : 'unsupported'} />
        <StatusRow
          label="Shared packages"
          value={[GAME_CORE_PACKAGE, GAME_CONTENT_PACKAGE].join(', ')}
        />
      </section>

      <PingTest socket={socket} />
      <DisplayPanel />
    </main>
  );
}
