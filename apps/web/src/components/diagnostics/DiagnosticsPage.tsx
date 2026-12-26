import { GAME_CONTENT_PACKAGE } from '@mortal-odyssey/game-content';
import { GAME_CORE_PACKAGE } from '@mortal-odyssey/game-core';

import { isAudioSupported } from '../../audio/audio-support.ts';
import { useHealth } from '../../hooks/use-health.ts';
import { useRealtime } from '../../hooks/use-realtime.ts';
import { useConnectionStore } from '../../stores/connection-store.ts';
import { useDiagnosticsStore } from '../../stores/diagnostics-store.ts';
import { Button } from '../ui/button.tsx';
import { PingTest } from './PingTest.tsx';
import { ScenePanel } from './ScenePanel.tsx';

function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm">
      <span>{label}</span>
      <span role="status" aria-label={label}>
        {value}
      </span>
    </div>
  );
}

/** Development-only page that verifies the technology stack. Not part of the game's UI. */
export default function DiagnosticsPage() {
  const health = useHealth();
  const socket = useRealtime();
  const realtimeStatus = useConnectionStore((state) => state.status);
  const { isRotating, toggleRotation } = useDiagnosticsStore();

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-xl font-medium">Mortal Odyssey</h1>
        <p className="text-sm text-muted-foreground">Technical diagnostics (development only)</p>
      </header>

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

      <section aria-label="3D scene" className="flex flex-col gap-3">
        <div className="h-80 border">
          <ScenePanel />
        </div>
        <Button variant="outline" className="self-start" onClick={toggleRotation}>
          {isRotating ? 'Pause rotation' : 'Resume rotation'}
        </Button>
      </section>
    </main>
  );
}
