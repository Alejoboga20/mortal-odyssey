import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import {
  findTile,
  type BoardModel,
  type HexCoordinate,
} from '../../features/board-rendering/index.ts';
import { useDisplayState, useGraphicsSettings } from '../../hooks/use-display.ts';
import { useInputState } from '../../hooks/use-input.ts';
import { LOCAL_PLAYER_SLOTS } from '../../input/index.ts';
import { focusTile } from './board-controls.ts';
import { DIRECTION_MODES, useBoardSandboxStore, type SandboxView } from './board-sandbox-store.ts';
import { BOARD_FIXTURES } from './fixtures.ts';
import { sandboxCamera, useSandboxBoard } from './sandbox-board.ts';
import { useBoardControls } from './use-board-controls.ts';

const PANEL =
  'absolute inset-y-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none bg-background p-4';
const NONE = 'none';
const ZOOM_STEP = 1.4;

const TOGGLES: [Exclude<keyof SandboxView, 'arePanelsOpen'>, string][] = [
  ['coordinates', 'Coordinate labels'],
  ['selection', 'Selection, hover and cursor'],
  ['reachability', 'Reachable and blocked tiles'],
  ['path', 'Path'],
  ['costs', 'Movement costs'],
  ['exploration', 'Exploration'],
  ['decorations', 'Terrain decorations'],
  ['markers', 'Markers'],
];

/** Development-only page that demonstrates the board renderer. Not part of the game's UI. */
export default function BoardSandboxPage() {
  const model = useSandboxBoard();
  useBoardControls(model);
  const arePanelsOpen = useBoardSandboxStore((state) => state.view.arePanelsOpen);
  const { updateView } = useBoardSandboxStore.getState();
  return (
    <>
      <main className={`${PANEL} left-0 border-r ${arePanelsOpen ? '' : 'hidden'}`}>
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-medium">Board Sandbox</h1>
          <p className="text-sm text-muted-foreground">
            Board rendering with fixed data (development only)
          </p>
          <PageLink to="/">Diagnostics and display settings</PageLink>
          <PageLink to="/controllers">Controllers</PageLink>
        </header>
        <BoardSection />
        <ControlSection />
        <HelpSection />
      </main>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
        <Button
          variant="outline"
          onClick={() => {
            sandboxCamera.reset();
          }}
        >
          Reset camera
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            updateView({ arePanelsOpen: !arePanelsOpen });
          }}
        >
          {arePanelsOpen ? 'Hide panels' : 'Show panels'}
        </Button>
      </div>
      {arePanelsOpen && (
        <aside aria-label="Inspection" className={`${PANEL} right-0 border-l`}>
          <TileSection model={model} />
          <CameraSection model={model} />
          <RenderingSection />
        </aside>
      )}
    </>
  );
}

function BoardSection() {
  const fixture = useBoardSandboxStore((state) => state.fixture);
  const view = useBoardSandboxStore((state) => state.view);
  const { chooseFixture, updateView } = useBoardSandboxStore.getState();
  return (
    <section aria-label="Board">
      <h2 className="font-medium">Board</h2>
      <Choice
        label="Fixture"
        options={BOARD_FIXTURES.map(({ id }) => id)}
        value={fixture.id}
        format={(id) => BOARD_FIXTURES.find((each) => each.id === id)?.name ?? id}
        onChange={(id) => {
          const chosen = BOARD_FIXTURES.find((each) => each.id === id);
          if (chosen) chooseFixture(chosen);
        }}
      />
      {TOGGLES.map(([name, label]) => (
        <Toggle
          key={name}
          label={label}
          isOn={view[name]}
          onChange={(isOn) => {
            updateView({ [name]: isOn });
          }}
        />
      ))}
      {view.exploration && !fixture.exploration && (
        <p className="pt-3 text-sm text-muted-foreground">
          This fixture has no exploration data, so every tile is visible.
        </p>
      )}
    </section>
  );
}

function ControlSection() {
  const activeSlot = useBoardSandboxStore((state) => state.activeSlot);
  const directionMode = useBoardSandboxStore((state) => state.directionMode);
  const { setActiveSlot, setDirectionMode } = useBoardSandboxStore.getState();
  const assignment = useInputState((state) => state.assignments[activeSlot]);
  const isConnected = useInputState((state) =>
    state.devices.some(({ id }) => id === assignment?.deviceId),
  );
  const device = assignment
    ? `${assignment.deviceName}${isConnected ? '' : ' (disconnected)'}`
    : NONE;
  return (
    <section aria-label="Control">
      <h2 className="font-medium">Control</h2>
      <Choice
        label="Board controlled by"
        options={LOCAL_PLAYER_SLOTS}
        value={activeSlot}
        format={(slot) => `Player ${slot}`}
        onChange={setActiveSlot}
      />
      <StatusRow label="Active input slot" value={`Player ${activeSlot}`} />
      <StatusRow label="Active device" value={device} />
      <Choice
        label="Directions move"
        options={DIRECTION_MODES}
        value={directionMode}
        onChange={setDirectionMode}
      />
      {!isConnected && (
        <p className="pt-3 text-sm">
          Press Enter, or A / Cross on a controller, to join. The mouse works without joining.
        </p>
      )}
    </section>
  );
}

function HelpSection() {
  return (
    <section aria-label="Help" className="flex flex-col gap-2 text-sm text-muted-foreground">
      <p>
        Mouse: click selects, drag pans, wheel zooms, right or Shift drag rotates. Click the board
        after using a panel, to give it the keyboard back.
      </p>
      <p>
        Keyboard: arrows or WASD move, Enter selects, Escape deselects, Space and F zoom, Q and E
        rotate, P focuses, M resets.
      </p>
      <p>
        Controller: directional pad or left stick moves, right stick pans, triggers zoom, bumpers
        rotate, A / Cross selects, B / Circle deselects, View / Create focuses, Menu / Options
        resets.
      </p>
    </section>
  );
}

const describe = (coordinate: HexCoordinate | null) =>
  coordinate ? `q ${coordinate.q}, r ${coordinate.r}` : NONE;

function TileSection({ model }: { model: BoardModel }) {
  const hovered = useBoardSandboxStore((state) => state.hovered);
  const cursor = useBoardSandboxStore((state) => state.cursor);
  const selected = useBoardSandboxStore((state) => state.selected);
  const tile = selected && findTile(model, selected);
  return (
    <section aria-label="Tile">
      {/* Leaves room for the full-screen button. */}
      <h2 className="pr-10 font-medium">Selected tile</h2>
      <StatusRow label="Coordinates" value={describe(selected)} />
      <StatusRow label="Terrain" value={tile ? tile.view.terrainId : NONE} />
      <StatusRow label="Elevation" value={tile ? String(tile.view.elevation) : NONE} />
      <StatusRow label="Traversable" value={tile ? (tile.view.traversable ? 'yes' : 'no') : NONE} />
      <StatusRow label="Movement cost" value={tile ? String(tile.view.movementCost) : NONE} />
      <StatusRow label="Exploration status" value={tile ? tile.status : NONE} />
      <StatusRow label="Cursor" value={describe(cursor)} />
      <StatusRow label="Hovered" value={describe(hovered)} />
    </section>
  );
}

function CameraSection({ model }: { model: BoardModel }) {
  const sample = useBoardSandboxStore((state) => state.sample);
  const selected = useBoardSandboxStore((state) => state.selected);
  const actions: [string, () => void][] = [
    [
      'Rotate left',
      () => {
        sandboxCamera.rotateStep(-1);
      },
    ],
    [
      'Rotate right',
      () => {
        sandboxCamera.rotateStep(1);
      },
    ],
    [
      'Zoom in',
      () => {
        sandboxCamera.zoomBy(ZOOM_STEP);
      },
    ],
    [
      'Zoom out',
      () => {
        sandboxCamera.zoomBy(1 / ZOOM_STEP);
      },
    ],
  ];
  return (
    <section aria-label="Camera">
      <h2 className="font-medium">Camera</h2>
      <StatusRow label="Zoom" value={sample ? `${sample.zoom.toFixed(2)}×` : NONE} />
      <StatusRow label="Rotation" value={sample ? `${sample.azimuthDegrees}°` : NONE} />
      <StatusRow label="Tilt" value={sample ? `${sample.elevationDegrees}°` : NONE} />
      <div className="grid grid-cols-2 gap-2 pt-3">
        {actions.map(([label, onClick]) => (
          <Button key={label} variant="outline" onClick={onClick}>
            {label}
          </Button>
        ))}
        <Button
          variant="outline"
          className="col-span-2"
          disabled={!selected}
          onClick={() => {
            focusTile({ model, camera: sandboxCamera }, selected);
          }}
        >
          Focus selected tile
        </Button>
      </div>
    </section>
  );
}

function RenderingSection() {
  const sample = useBoardSandboxStore((state) => state.sample);
  const viewport = useDisplayState((state) => state.viewport);
  const resolution = useDisplayState((state) => state.renderResolution);
  const { quality } = useGraphicsSettings();
  const show = (value: number | undefined) =>
    value === undefined ? NONE : value.toLocaleString('en');
  return (
    <section aria-label="Rendering">
      <h2 className="font-medium">Rendering</h2>
      <StatusRow label="Viewport" value={`${viewport.width} × ${viewport.height}`} />
      <StatusRow
        label="Rendering resolution"
        value={resolution ? `${resolution.width} × ${resolution.height}` : NONE}
      />
      <StatusRow label="Graphics quality" value={quality} />
      <StatusRow label="Tiles" value={show(sample?.tileCount)} />
      <StatusRow label="Draw calls" value={show(sample?.drawCalls)} />
      <StatusRow label="Triangles" value={show(sample?.triangles)} />
      <StatusRow label="Frames per second" value={show(sample?.framesPerSecond)} />
    </section>
  );
}
