import { GAMEPAD_LABELS, keyLabel } from '../../components/controllers/control-labels.ts';
import type { GamepadControl } from '../../input/bindings.ts';
import { inputSystem, type InputDevice } from '../../input/index.ts';
import {
  COMMAND_ACTIONS,
  DIRECTION_ACTIONS,
  type Direction,
  type UiCommand,
} from '../navigation/commands.ts';

export type GlyphShape = 'face' | 'shoulder' | 'system' | 'dpad' | 'stick' | 'key';

/** One physical control, ready to be drawn. */
export interface Glyph {
  readonly shape: GlyphShape;
  /** What is printed on it. */
  readonly label: string;
  /** For screen readers. */
  readonly name: string;
  /** Which way a stick or the directional pad is pushed. All of them without one. */
  readonly direction?: Direction;
}

export type HintDevice = Pick<InputDevice, 'kind' | 'gamepadFamily'>;

/** What a hint is for: a command, moving the focus, or a stick that a scene reads. */
export type HintSubject = UiCommand | 'navigate' | 'left-stick' | 'right-stick' | 'triggers';

function shapeOf(control: GamepadControl): GlyphShape {
  if (control.startsWith('FACE_')) return 'face';
  if (control.startsWith('DPAD_')) return 'dpad';
  if (control.includes('_STICK_')) return 'stick';
  return control === 'SELECT' || control === 'START' || control === 'HOME' ? 'system' : 'shoulder';
}

export function gamepadGlyph(control: GamepadControl, family: InputDevice['gamepadFamily']): Glyph {
  const label = GAMEPAD_LABELS[family][control];
  const name = control.startsWith('DPAD_') ? 'Directional pad' : `${label} button`;
  return { shape: shapeOf(control), label, name };
}

const keyGlyph = (code: string): Glyph => ({
  shape: 'key',
  label: keyLabel(code),
  name: `${code.replace(/^Key/, '')} key`,
});

const isGlyph = (glyph: Glyph | undefined): glyph is Glyph => glyph !== undefined;

/**
 * The controls to show for something on a device, from the current bindings. Empty when the device has none,
 * such as sticks on a keyboard.
 */
export function glyphsFor(subject: HintSubject, device: HintDevice): readonly Glyph[] {
  const { bindings } = inputSystem;
  const { gamepadFamily } = device;
  const isGamepad = device.kind === 'gamepad';
  switch (subject) {
    case 'navigate':
      return isGamepad
        ? [
            { shape: 'dpad', label: '', name: 'Directional pad' },
            { shape: 'stick', label: 'L', name: 'Left stick' },
          ]
        : (['up', 'left', 'down', 'right'] as const)
            .map((direction) => bindings.keyboard[DIRECTION_ACTIONS[direction]][0])
            .map((code) => (code === undefined ? undefined : keyGlyph(code)))
            .filter(isGlyph);
    case 'left-stick':
      return isGamepad ? [{ shape: 'stick', label: 'L', name: 'Left stick' }] : [];
    case 'right-stick':
      return isGamepad ? [{ shape: 'stick', label: 'R', name: 'Right stick' }] : [];
    case 'triggers':
      return isGamepad
        ? [
            gamepadGlyph('LEFT_TRIGGER', gamepadFamily),
            gamepadGlyph('RIGHT_TRIGGER', gamepadFamily),
          ]
        : [];
    default: {
      // The first control is the one to teach. The others are alternatives.
      const action = COMMAND_ACTIONS[subject];
      const control = bindings.gamepad[action][0];
      const code = bindings.keyboard[action][0];
      if (isGamepad) return control ? [gamepadGlyph(control, gamepadFamily)] : [];
      return code === undefined ? [] : [keyGlyph(code)];
    }
  }
}
