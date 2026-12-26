import { useEffect } from 'react';

import { useInputState, useInputSystem } from '../../hooks/use-input.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS } from '../../input/index.ts';
import { StatusRow } from '../StatusRow.tsx';
import { ActionLog } from './ActionLog.tsx';
import { GamepadAccessNotice } from './GamepadAccessNotice.tsx';
import { PlayerCard } from './PlayerCard.tsx';
import { RawInputPanel } from './RawInputPanel.tsx';

/**
 * Checks controllers before playing. Part of production builds. It is a tool: neither the
 * game's player selection nor a precedent for its visual identity.
 */
export default function ControllersPage() {
  useInputSystem();
  const availability = useInputState((state) => state.gamepadAvailability);
  const isListening = useInputState((state) => state.isListening);
  const devices = useInputState((state) => state.devices);
  const controllerCount = devices.filter(({ kind }) => kind === 'gamepad').length;

  useEffect(() => {
    inputSystem.setJoiningEnabled(true);
    return () => {
      inputSystem.setJoiningEnabled(false);
    };
  }, []);

  return (
    <div className="dark min-h-dvh bg-background text-foreground scheme-dark">
      <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
        <header className="border-b pb-6">
          <h1 className="text-2xl font-medium uppercase">Mortal Odyssey</h1>
          <p className="text-muted-foreground">Controllers</p>
        </header>

        <div className="flex items-baseline justify-between gap-4">
          <p className="text-muted-foreground">Connected controllers</p>
          <p role="status" aria-label="Connected controllers" className="text-xl font-medium">
            {controllerCount} / {LOCAL_PLAYER_SLOTS.length}
          </p>
        </div>
        <GamepadAccessNotice availability={availability} controllerCount={controllerCount} />

        <div className="grid gap-4 md:grid-cols-2">
          {LOCAL_PLAYER_SLOTS.map((slot) => (
            <PlayerCard key={slot} slot={slot} />
          ))}
        </div>

        <details className="rounded-2xl border p-4">
          <summary className="cursor-pointer">Advanced</summary>
          <div className="flex flex-col gap-6 pt-4">
            <section aria-label="Environment">
              <StatusRow label="Secure context" value={window.isSecureContext ? 'yes' : 'no'} />
              <StatusRow label="Gamepad API" value={availability} />
              <StatusRow
                label="Reading input"
                value={isListening ? 'yes' : 'no, page not focused'}
              />
            </section>
            <ActionLog />
            <section aria-label="Raw input" className="flex flex-col gap-3">
              <h2 className="font-medium">Raw input</h2>
              <p className="text-sm text-muted-foreground">
                As the browser reports it: no dead zones, no bindings, y = down.
              </p>
              {devices.map((device) => (
                <RawInputPanel key={device.id} device={device} />
              ))}
            </section>
          </div>
        </details>
      </main>
    </div>
  );
}
