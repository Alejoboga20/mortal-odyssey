import { useId, type ReactNode } from 'react';

import type { StandardButton } from '../../input/adapters/gamepad.ts';
import { inputSystem } from '../../input/index.ts';
import { describeButton, GAMEPAD_LABELS, type GamepadFamily } from './control-labels.ts';

/** How far the drawn stick moves, in SVG units. */
export const STICK_REACH = 20;

/** Face button colors, from bottom and clockwise as in the "standard" button order. */
const FACE_COLORS: Record<GamepadFamily, Record<string, string>> = {
  xbox: {
    FACE_BOTTOM: '#8dbb7c',
    FACE_RIGHT: '#c96a63',
    FACE_LEFT: '#6a9fdc',
    FACE_TOP: '#e3c75a',
  },
  playstation: {
    FACE_BOTTOM: '#7fa6de',
    FACE_RIGHT: '#d9736c',
    FACE_LEFT: '#d08cc0',
    FACE_TOP: '#6fbf9f',
  },
};

const FACE_POSITIONS = [
  ['FACE_BOTTOM', 456, 187],
  ['FACE_RIGHT', 511, 133],
  ['FACE_LEFT', 401, 133],
  ['FACE_TOP', 456, 79],
] as const;

/** The two families swap the left stick and the D-pad. */
const LEFT_SIDE = {
  xbox: { stick: [155, 135], dpad: [227, 225] },
  playstation: { stick: [227, 225], dpad: [155, 135] },
} as const;

/** One arm of the D-pad, pointing up from its center. */
const DPAD_ARMS = [
  ['DPAD_UP', 0],
  ['DPAD_RIGHT', 90],
  ['DPAD_DOWN', 180],
  ['DPAD_LEFT', 270],
] as const;

const LIT = 'data-[active=true]:fill-white';

interface Props {
  family: GamepadFamily;
}

/** A controller whose parts are lit, moved and filled by `live-updates.ts`. */
export function ControllerDrawing({ family }: Props) {
  const labels = GAMEPAD_LABELS[family];
  const { stick, dpad } = LEFT_SIDE[family];

  return (
    <svg
      viewBox="0 -50 610 420"
      role="img"
      aria-label={family === 'xbox' ? 'Controller' : 'PlayStation controller'}
      className="mx-auto w-full max-w-md text-center select-none"
    >
      <Trigger name="LEFT_TRIGGER" x={125} label={labels.LEFT_TRIGGER} family={family} />
      <Trigger name="RIGHT_TRIGGER" x={395} label={labels.RIGHT_TRIGGER} family={family} />
      <Bumper name="LEFT_BUMPER" x={105} label={labels.LEFT_BUMPER} family={family} />
      <Bumper name="RIGHT_BUMPER" x={375} label={labels.RIGHT_BUMPER} family={family} />

      <path
        d="M150 45H460C520 45 550 95 562 145L602 290C608 345 590 365 536 350L432 280H178L74 350C20 365 2 345 8 290L48 145C60 95 90 45 150 45Z"
        className="fill-[#3b3b42] stroke-[#74747e]"
        strokeWidth={5}
        strokeLinejoin="round"
      />

      <Part name="HOME" family={family}>
        <circle cx={305} cy={85} r={22} className="fill-inherit" />
      </Part>
      <Part name="SELECT" family={family}>
        <rect x={248} y={140} width={34} height={18} rx={7} className="fill-inherit" />
      </Part>
      <Part name="START" family={family}>
        <rect x={328} y={140} width={34} height={18} rx={7} className="fill-inherit" />
      </Part>

      {DPAD_ARMS.map(([name, angle]) => (
        <Part key={name} name={name} family={family}>
          <path
            d="M0 0L-15 -15V-46H15V-15Z"
            transform={`translate(${dpad[0]} ${dpad[1]}) rotate(${angle})`}
            className="fill-inherit"
          />
        </Part>
      ))}

      <Stick name="left" button="LEFT_STICK_PRESS" x={stick[0]} y={stick[1]} family={family} />
      <Stick name="right" button="RIGHT_STICK_PRESS" x={383} y={225} family={family} />

      {FACE_POSITIONS.map(([name, x, y]) => (
        <g
          key={name}
          data-lamp={name}
          data-active="false"
          style={{ color: FACE_COLORS[family][name] }}
          className="group"
        >
          <title>{describeButton(inputSystem.bindings, name, family)}</title>
          <circle
            cx={x}
            cy={y}
            r={25}
            stroke="currentColor"
            strokeWidth={4}
            className="fill-[#24242a] group-data-[active=true]:fill-current"
          />
          <Label x={x} y={y} className="fill-current text-2xl group-data-[active=true]:fill-black">
            {labels[name]}
          </Label>
        </g>
      ))}
    </svg>
  );
}

function Label({ x, y, className, children }: LabelProps) {
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      aria-hidden
      className={`font-medium ${className}`}
    >
      {children}
    </text>
  );
}
interface LabelProps {
  x: number;
  y: number;
  className: string;
  children: ReactNode;
}

function Part({ name, family, children }: Props & { name: StandardButton; children: ReactNode }) {
  return (
    <g data-lamp={name} data-active="false" className={`fill-[#9a9ca3] ${LIT}`}>
      <title>{describeButton(inputSystem.bindings, name, family)}</title>
      {children}
    </g>
  );
}

type ShoulderProps = Props & { name: StandardButton; x: number; label: string };

function Bumper({ name, x, label, family }: ShoulderProps) {
  return (
    <g data-lamp={name} data-active="false" className="group">
      <title>{describeButton(inputSystem.bindings, name, family)}</title>
      <rect
        x={x}
        y={12}
        width={130}
        height={44}
        rx={14}
        className="fill-[#8b8d94] group-data-[active=true]:fill-white"
      />
      <Label x={x + 65} y={27} className="fill-black text-base">
        {label}
      </Label>
    </g>
  );
}

function Trigger({ name, x, label, family }: ShoulderProps) {
  const clipId = useId();
  return (
    <g>
      <title>{describeButton(inputSystem.bindings, name, family)}</title>
      <clipPath id={clipId}>
        <rect x={x} y={-44} width={90} height={50} rx={14} />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect x={x} y={-44} width={90} height={50} className="fill-[#4b4b53]" />
        <g transform={`translate(${x} 6)`}>
          <rect
            data-fill={name}
            transform="scale(1 0)"
            y={-50}
            width={90}
            height={50}
            className="fill-[#4ea85a]"
          />
        </g>
      </g>
      <Label x={x + 45} y={-19} className="fill-white text-base">
        {label}
      </Label>
    </g>
  );
}

function Stick({
  name,
  button,
  x,
  y,
  family,
}: Props & { name: string; button: StandardButton; x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <title>{describeButton(inputSystem.bindings, button, family)}</title>
      <circle r={49} className="fill-[#24242a] stroke-[#8b8d94]" strokeWidth={4} />
      <g data-knob={name}>
        <circle r={30} data-lamp={button} data-active="false" className={`fill-[#70757f] ${LIT}`} />
      </g>
    </g>
  );
}
