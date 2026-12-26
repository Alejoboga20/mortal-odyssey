import { keyLabel } from './control-labels.ts';

/** `KeyboardEvent.code`, column, row and width, in keys. */
const KEYS: readonly (readonly [string, number, number, number])[] = [
  ['Escape', 0, 0, 1],
  ['KeyQ', 1.5, 1, 1],
  ['KeyW', 2.5, 1, 1],
  ['KeyE', 3.5, 1, 1],
  ['KeyP', 6.5, 1, 1],
  ['KeyA', 1.75, 2, 1],
  ['KeyS', 2.75, 2, 1],
  ['KeyD', 3.75, 2, 1],
  ['KeyF', 4.75, 2, 1],
  ['Enter', 7.25, 2, 1.75],
  ['KeyM', 6, 3, 1],
  ['Space', 2.5, 4, 3.5],
  ['ArrowUp', 8, 3, 1],
  ['ArrowLeft', 7, 4, 1],
  ['ArrowDown', 8, 4, 1],
  ['ArrowRight', 9, 4, 1],
];
const SIZE = 46;
const GAP = 4;

const SHAPE =
  'fill-[#3b3b42] stroke-[#74747e] group-data-[active=true]:fill-white group-data-[active=true]:stroke-white';

/** The bound keys and mouse buttons, lit by `live-updates.ts`. */
export function KeyboardDrawing() {
  return (
    <svg
      viewBox="0 -50 610 420"
      role="img"
      aria-label="Keyboard and mouse"
      className="mx-auto w-full max-w-md select-none"
    >
      <g transform="translate(6 40)">
        {KEYS.map(([code, column, row, width]) => {
          const box = { x: column * SIZE, y: row * SIZE, width: width * SIZE - GAP };
          return (
            <g key={code} data-lamp={code} data-active="false" className="group">
              <rect {...box} height={SIZE - GAP} rx={8} strokeWidth={3} className={SHAPE} />
              <text
                x={box.x + box.width / 2}
                y={box.y + (SIZE - GAP) / 2}
                textAnchor="middle"
                dominantBaseline="central"
                aria-hidden
                className="fill-white text-base group-data-[active=true]:fill-black"
              >
                {keyLabel(code)}
              </text>
            </g>
          );
        })}
      </g>
      <g transform="translate(500 90)" strokeWidth={3}>
        <path d="M0 60H100V110A50 50 0 0 1 0 110Z" className="fill-[#3b3b42] stroke-[#74747e]" />
        <g data-lamp="LEFT" data-active="false" className="group">
          <path d="M50 0A50 50 0 0 0 0 50V60H50Z" className={SHAPE} />
        </g>
        <g data-lamp="RIGHT" data-active="false" className="group">
          <path d="M50 0A50 50 0 0 1 100 50V60H50Z" className={SHAPE} />
        </g>
      </g>
    </svg>
  );
}
