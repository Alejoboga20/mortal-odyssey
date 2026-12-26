import { useRef, useState } from 'react';

import { useInputState } from '../../hooks/use-input.ts';
import { STANDARD_BUTTONS, type StandardButton } from '../../input/adapters/gamepad.ts';
import {
  INPUT_ACTIONS,
  inputSystem,
  type InputDevice,
  type LocalPlayerSlot,
} from '../../input/index.ts';
import { Button } from '../ui/button.tsx';
import { describeBinding, GAMEPAD_LABELS } from './control-labels.ts';
import { ControllerDrawing, STICK_REACH } from './ControllerDrawing.tsx';
import { KeyboardDrawing } from './KeyboardDrawing.tsx';
import { formatStick, updateFill, updateKnob, updateLamps, updateText } from './live-updates.ts';
import { useInputFrame } from './use-input-frame.ts';

const TEST_VIBRATION = { durationMs: 400, strong: 0.8, weak: 0.8 };

/** What an empty slot shows. */
const PLACEHOLDER = { kind: 'gamepad', gamepadFamily: 'xbox' } as const;

export function PlayerCard({ slot }: { slot: LocalPlayerSlot }) {
  const assignment = useInputState((state) => state.assignments[slot]);
  const devices = useInputState((state) => state.devices);
  const isJoinTarget = useInputState((state) => state.joinTarget === slot);
  const device = devices.find(({ id }) => id === assignment?.deviceId);

  let status = 'Press A / ✕ to join';
  let statusColor = 'text-muted-foreground';
  if (isJoinTarget) {
    status = 'Waiting: press A / ✕ or Enter';
    statusColor = 'text-amber-400';
  } else if (device) {
    status = 'Connected';
    statusColor = 'text-green-500';
  } else if (assignment) {
    status = 'Disconnected, slot reserved';
    statusColor = 'text-red-400';
  }

  return (
    <section
      aria-label={`Player ${slot}`}
      className="flex flex-col gap-4 rounded-2xl border p-4 text-sm"
    >
      <h2 className="text-lg font-medium">Player {slot}</h2>

      <LiveInput key={device?.id ?? 'none'} slot={slot} device={device}>
        <div className="text-center">
          <p>{assignment?.deviceName ?? 'No device'}</p>
          <p role="status" aria-label={`Player ${slot} status`} className={statusColor}>
            {status}
          </p>
        </div>
        {device && !device.hasStandardMapping && (
          <p role="alert" className="rounded-lg border border-destructive p-3">
            The browser does not know this controller’s layout, so its buttons do nothing. Try
            Chrome or Edge, or the controller’s Xbox mode. “Advanced” shows its raw input.
          </p>
        )}
      </LiveInput>

      <SlotControls slot={slot} device={device} />
    </section>
  );
}

function SlotControls({
  slot,
  device,
}: {
  slot: LocalPlayerSlot;
  device: InputDevice | undefined;
}) {
  const isAssigned = useInputState((state) => state.assignments[slot] !== null);
  const isJoinTarget = useInputState((state) => state.joinTarget === slot);
  const devices = useInputState((state) => state.devices);
  const [vibrationResult, setVibrationResult] = useState('');

  const testVibration = async () => {
    setVibrationResult((await inputSystem.vibrate(slot, TEST_VIBRATION)) ? 'Sent' : 'Refused');
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
      <select
        aria-label={`Device of player ${slot}`}
        className="h-8 w-full rounded-lg border bg-background px-2"
        value={device?.id ?? ''}
        onChange={(event) => {
          if (event.target.value) inputSystem.assignDevice(slot, event.target.value);
          else inputSystem.unassignSlot(slot);
        }}
      >
        <option value="">{isAssigned && !device ? 'Disconnected' : 'No device'}</option>
        {devices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name} ({id})
          </option>
        ))}
      </select>
      <Button
        variant="outline"
        aria-pressed={isJoinTarget}
        onClick={(event) => {
          // Otherwise Enter would press this button again instead of joining.
          event.currentTarget.blur();
          inputSystem.setJoinTarget(isJoinTarget ? null : slot);
        }}
      >
        {isJoinTarget ? 'Cancel' : 'Wait for device'}
      </Button>
      <Button
        variant="outline"
        disabled={!isAssigned}
        onClick={() => {
          inputSystem.unassignSlot(slot);
        }}
      >
        Unassign
      </Button>
      <Button
        variant="outline"
        disabled={!device?.canVibrate}
        title={device && !device.canVibrate ? 'Not supported by this device or browser' : undefined}
        onClick={() => void testVibration()}
      >
        Test vibration
      </Button>
      <span role="status" aria-label={`Player ${slot} vibration result`}>
        {vibrationResult}
      </span>
    </div>
  );
}

interface LiveInputProps {
  slot: LocalPlayerSlot;
  device: InputDevice | undefined;
  children: React.ReactNode;
}

/** The parts that change every frame. Remounted with each device, so they start neutral. */
function LiveInput({ slot, device, children }: LiveInputProps) {
  const root = useRef<HTMLDivElement>(null);
  const shown = device ?? PLACEHOLDER;
  const labels = GAMEPAD_LABELS[shown.gamepadFamily];

  useInputFrame(() => {
    const player = inputSystem.player(slot);
    const active = INPUT_ACTIONS.filter((action) => player.isActive(action));
    const leftStick = player.analog('NAVIGATION');
    const rightStick = player.analog('SECONDARY');

    // Physical controls are for this page only. Everything else consumes actions.
    const raw = device ? inputSystem.readRaw(device.id) : null;
    const isKnownGamepad = raw?.kind === 'gamepad' && device?.hasStandardMapping;
    const valueOf = (name: string) =>
      (isKnownGamepad && raw.buttons[STANDARD_BUTTONS.indexOf(name as StandardButton)]) || 0;
    const pressed = new Set<string>(
      raw?.kind === 'keyboard-mouse' ? [...raw.keys, ...raw.mouse.buttons] : [],
    );

    updateLamps(
      root.current,
      (name) =>
        active.some((action) => action === name) || pressed.has(name) || valueOf(name) > 0.1,
    );
    updateKnob(root.current, 'left', leftStick, STICK_REACH);
    updateKnob(root.current, 'right', rightStick, STICK_REACH);
    updateFill(root.current, 'LEFT_TRIGGER', valueOf('LEFT_TRIGGER'));
    updateFill(root.current, 'RIGHT_TRIGGER', valueOf('RIGHT_TRIGGER'));
    updateText(root.current, 'action', active.join(', ') || 'IDLE');
    updateText(root.current, 'left-stick', formatStick(leftStick));
    updateText(root.current, 'right-stick', formatStick(rightStick));
    updateText(root.current, 'left-trigger', valueOf('LEFT_TRIGGER').toFixed(2));
    updateText(root.current, 'right-trigger', valueOf('RIGHT_TRIGGER').toFixed(2));
  });

  return (
    <div ref={root} className="flex flex-1 flex-col gap-4">
      <div className={device?.hasStandardMapping ? '' : 'opacity-40'}>
        {shown.kind === 'gamepad' ? (
          <ControllerDrawing family={shown.gamepadFamily} />
        ) : (
          <KeyboardDrawing />
        )}
      </div>
      {children}

      <dl className="flex flex-col gap-2 border-t pt-4">
        <Value label="Active action" name="action" initial="IDLE" />
        <Value
          label={shown.kind === 'gamepad' ? 'Left stick' : 'Direction'}
          name="left-stick"
          initial="0.00, 0.00"
        />
        {shown.kind === 'gamepad' && (
          <>
            <Value label="Right stick" name="right-stick" initial="0.00, 0.00" />
            <Value label={labels.LEFT_TRIGGER} name="left-trigger" initial="0.00" />
            <Value label={labels.RIGHT_TRIGGER} name="right-trigger" initial="0.00" />
          </>
        )}
      </dl>

      <ul aria-label="Button mapping" className="grid grid-cols-2 gap-1 border-t pt-4 text-xs">
        {INPUT_ACTIONS.map((action) => (
          <li
            key={action}
            data-lamp={action}
            data-active="false"
            className="flex justify-between gap-2 rounded px-2 py-1 data-[active=true]:bg-green-500 data-[active=true]:text-black"
          >
            <span>{action}</span>
            <kbd className="text-right font-sans opacity-70">
              {describeBinding(inputSystem.bindings, action, shown)}
            </kbd>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Value({ label, name, initial }: { label: string; name: string; initial: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd data-text={name} className="text-right tabular-nums">
        {initial}
      </dd>
    </div>
  );
}
