import { useEffect } from 'react';

import { useInputState, useInputSystem } from '../../../hooks/use-input.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS } from '../../../input/index.ts';
import { StatusRow } from '../StatusRow.tsx';
import { ActionLog } from './ActionLog.tsx';
import { GamepadAccessNotice } from './GamepadAccessNotice.tsx';
import { PlayerSlotPanel } from './PlayerSlotPanel.tsx';
import { RawInputPanel } from './RawInputPanel.tsx';

/** Development-only page that verifies the input system. Not the game's player selection. */
export default function InputDiagnosticsPage() {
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
    <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-xl font-medium">Input diagnostics</h1>
        <p className="text-sm text-muted-foreground">
          Development only. Press A / Cross on a controller, or Enter, to join.
        </p>
        <a href="/" className="text-sm underline">
          Technical diagnostics
        </a>
      </header>

      <section aria-label="Environment" className="flex flex-col gap-3">
        <div>
          <StatusRow label="Secure context" value={window.isSecureContext ? 'yes' : 'no'} />
          <StatusRow label="Gamepad API" value={availability} />
          <StatusRow label="Controllers discovered" value={String(controllerCount)} />
          <StatusRow label="Reading input" value={isListening ? 'yes' : 'no, page not focused'} />
        </div>
        <GamepadAccessNotice availability={availability} controllerCount={controllerCount} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {LOCAL_PLAYER_SLOTS.map((slot) => (
          <PlayerSlotPanel key={slot} slot={slot} />
        ))}
      </div>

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
    </main>
  );
}
