import { useRef, useState } from 'react';

import { useInputState } from '../../../hooks/use-input.ts';
import { STANDARD_BUTTONS, type StandardButton } from '../../../input/adapters/gamepad.ts';
import { inputSystem, type LocalPlayerSlot } from '../../../input/index.ts';
import { INPUT_ACTIONS } from '../../../input/types.ts';
import { Button } from '../../ui/button.tsx';
import { updateLamps, updateStick, updateTrigger } from './meter-updates.ts';
import { Lamp, StickMeter, TriggerMeter } from './Meters.tsx';
import { useInputFrame } from './use-input-frame.ts';

/** Xbox and PlayStation labels of the standard buttons. */
const BUTTON_LABELS: Record<StandardButton, string> = {
  FACE_BOTTOM: 'A / ✕',
  FACE_RIGHT: 'B / ○',
  FACE_LEFT: 'X / □',
  FACE_TOP: 'Y / △',
  LEFT_BUMPER: 'LB',
  RIGHT_BUMPER: 'RB',
  LEFT_TRIGGER: 'LT',
  RIGHT_TRIGGER: 'RT',
  SELECT: 'Select',
  START: 'Start',
  LEFT_STICK_PRESS: 'L3',
  RIGHT_STICK_PRESS: 'R3',
  DPAD_UP: '↑',
  DPAD_DOWN: '↓',
  DPAD_LEFT: '←',
  DPAD_RIGHT: '→',
  HOME: 'Home',
};

const TEST_VIBRATION = { durationMs: 400, strong: 0.8, weak: 0.8 };

export function PlayerSlotPanel({ slot }: { slot: LocalPlayerSlot }) {
  const assignment = useInputState((state) => state.assignments[slot]);
  const devices = useInputState((state) => state.devices);
  const isJoinTarget = useInputState((state) => state.joinTarget === slot);
  const device = devices.find(({ id }) => id === assignment?.deviceId);
  const [vibrationResult, setVibrationResult] = useState('');

  const testVibration = async () => {
    setVibrationResult((await inputSystem.vibrate(slot, TEST_VIBRATION)) ? 'Sent' : 'Refused');
  };

  let mapping = '–';
  if (device?.kind === 'keyboard-mouse') mapping = 'keyboard and mouse';
  else if (device) mapping = device.hasStandardMapping ? 'standard' : 'non-standard';

  return (
    <section aria-label={`Player ${slot}`} className="flex flex-col gap-3 border p-4 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-medium">Player {slot}</h2>
        <span role="status" aria-label={`Player ${slot} status`}>
          {isJoinTarget && 'Waiting: press A / Cross or Enter'}
          {!isJoinTarget && !assignment && 'Press A / Cross to join'}
          {!isJoinTarget && assignment && (device ? 'Connected' : 'Disconnected, slot reserved')}
        </span>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt>Device</dt>
        <dd>{assignment ? `${assignment.deviceName} (${assignment.deviceId})` : 'none'}</dd>
        <dt>Mapping</dt>
        <dd>{mapping}</dd>
        <dt>Vibration</dt>
        <dd>{device ? (device.canVibrate ? 'supported' : 'unsupported') : '–'}</dd>
      </dl>
      {device && !device.hasStandardMapping && (
        <p role="alert" className="border border-destructive p-2">
          The browser does not know this controller’s layout, so it produces no actions. Its raw
          input is shown below. Try another browser, or the controller’s Xbox mode.
        </p>
      )}

      <LiveInput slot={slot} />

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`Device of player ${slot}`}
          className="h-8 border bg-background px-2"
          value={device?.id ?? ''}
          onChange={(event) => {
            if (event.target.value) inputSystem.assignDevice(slot, event.target.value);
            else inputSystem.unassignSlot(slot);
          }}
        >
          <option value="">{assignment && !device ? 'Disconnected' : 'No device'}</option>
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
          disabled={!assignment}
          onClick={() => {
            inputSystem.unassignSlot(slot);
          }}
        >
          Unassign
        </Button>
        <Button
          variant="outline"
          disabled={!device?.canVibrate}
          onClick={() => void testVibration()}
        >
          Test vibration
        </Button>
        <span role="status" aria-label={`Player ${slot} vibration result`}>
          {vibrationResult}
        </span>
      </div>
    </section>
  );
}

function LiveInput({ slot }: { slot: LocalPlayerSlot }) {
  const actions = useRef<HTMLDivElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const leftStick = useRef<HTMLDivElement>(null);
  const rightStick = useRef<HTMLDivElement>(null);
  const leftTrigger = useRef<HTMLDivElement>(null);
  const rightTrigger = useRef<HTMLDivElement>(null);

  useInputFrame(() => {
    const player = inputSystem.player(slot);
    updateLamps(actions.current, (name) =>
      INPUT_ACTIONS.some((action) => action === name && player.isActive(action)),
    );
    updateStick(leftStick.current, player.analog('NAVIGATION'));
    updateStick(rightStick.current, player.analog('SECONDARY'));

    // Physical buttons are for this page only. Everything else consumes actions.
    const deviceId = inputSystem.store.getState().assignments[slot]?.deviceId;
    const raw = deviceId ? inputSystem.readRaw(deviceId) : null;
    const values = raw?.kind === 'gamepad' ? raw.buttons : [];
    const valueOf = (name: StandardButton) => values[STANDARD_BUTTONS.indexOf(name)] ?? 0;
    updateLamps(buttons.current, (name) => valueOf(name as StandardButton) > 0.1);
    updateTrigger(leftTrigger.current, valueOf('LEFT_TRIGGER'));
    updateTrigger(rightTrigger.current, valueOf('RIGHT_TRIGGER'));
  });

  return (
    <>
      <div ref={actions} role="group" aria-label="Active actions" className="flex flex-wrap gap-1">
        {INPUT_ACTIONS.map((action) => (
          <Lamp key={action} name={action}>
            {action}
          </Lamp>
        ))}
      </div>
      <div className="flex items-start gap-4">
        <StickMeter ref={leftStick} label="Left stick" />
        <StickMeter ref={rightStick} label="Right stick" />
        <div className="flex flex-1 flex-col gap-2">
          <TriggerMeter ref={leftTrigger} label="LT" />
          <TriggerMeter ref={rightTrigger} label="RT" />
          <div ref={buttons} role="group" aria-label="Buttons" className="flex flex-wrap gap-1">
            {STANDARD_BUTTONS.map((name) => (
              <Lamp key={name} name={name}>
                {BUTTON_LABELS[name]}
              </Lamp>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
