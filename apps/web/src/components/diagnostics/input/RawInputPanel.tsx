import { useRef } from 'react';

import { inputSystem, type InputDevice } from '../../../input/index.ts';
import type { RawInput } from '../../../input/input-system.ts';
import { useInputFrame } from './use-input-frame.ts';

const list = (values: readonly number[]) =>
  values.map((value, index) => `${index}: ${value.toFixed(2)}`).join('  ');

function describe(raw: RawInput | null): string {
  if (!raw) return 'No data';
  if (raw.kind === 'gamepad') return `Buttons  ${list(raw.buttons)}\nAxes     ${list(raw.axes)}`;
  const { buttons, pointer } = raw.mouse;
  return [
    `Keys     ${[...raw.keys].join(' ') || 'none'}`,
    `Mouse    ${[...buttons].join(' ') || 'none'}`,
    `Pointer  ${pointer.x.toFixed(2)}, ${pointer.y.toFixed(2)}`,
  ].join('\n');
}

export function RawInputPanel({ device }: { device: InputDevice }) {
  const output = useRef<HTMLPreElement>(null);

  useInputFrame(() => {
    if (output.current) output.current.textContent = describe(inputSystem.readRaw(device.id));
  });

  return (
    <div className="border p-3 text-xs">
      <h3>
        {device.name} ({device.id})
      </h3>
      <pre
        ref={output}
        role="group"
        aria-label={`Raw input of ${device.id}`}
        className="whitespace-pre-wrap tabular-nums"
      />
    </div>
  );
}
