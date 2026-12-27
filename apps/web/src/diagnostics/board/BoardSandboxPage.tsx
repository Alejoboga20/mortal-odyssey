import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { useInputState } from '../../hooks/use-input.ts';
import {
  activeSlot,
  DIRECTION_MODES,
  useBoardSandboxStore,
  type SandboxView,
} from './board-sandbox-store.ts';
import { BOARD_FIXTURES } from './fixtures.ts';
import { DiceSection } from './panels/DiceSection.tsx';
import { range } from './panels/format.ts';
import { CameraSection, RenderingSection, TileSection } from './panels/InspectionSections.tsx';
import { MovementSection } from './panels/MovementSection.tsx';
import { PartySection, PlayerDevice } from './panels/PartySection.tsx';
import { mouseSlot, sandboxCamera, useSandboxBoard } from './sandbox-board.ts';
import { useBoardControls } from './use-board-controls.ts';

const PANEL =
  'absolute inset-y-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none bg-background p-4';
const SIGHT_RADII = range(0, 5);

const TOGGLES: [Exclude<keyof SandboxView, 'arePanelsOpen'>, string][] = [
  ['coordinates', 'Coordinate labels'],
  ['selection', 'Selection, hover and cursor'],
  ['reachability', 'Reachable tiles'],
  ['unreachable', 'Known tiles without a way'],
  ['path', 'Path'],
  ['costs', 'Movement costs'],
  ['decorations', 'Terrain decorations'],
  ['models', '3D models'],
  ['boundary', 'Boundary tiles'],
  ['wholeBoard', 'Whole board, without fog (debug)'],
];

/** Development-only page where the technical systems work together. Not part of the game's UI. */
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
            Technical integration (development only). Terrain, costs, budgets and sight are
            diagnostic values, not game rules.
          </p>
          <PageLink to="/">Diagnostics and display settings</PageLink>
          <PageLink to="/controllers">Controllers</PageLink>
          <PageLink to="/asset-studio">Asset Studio</PageLink>
        </header>
        <PartySection model={model} />
        <ControlSection />
        <BoardSection />
        <DiceSection />
        <HelpSection />
      </main>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        <ActiveCharacter />
        <div className="flex gap-2">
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
      </div>
      {arePanelsOpen && (
        <aside aria-label="Inspection" className={`${PANEL} right-0 border-l`}>
          <MovementSection model={model} />
          <TileSection />
          <CameraSection model={model} />
          <RenderingSection />
        </aside>
      )}
    </>
  );
}

/** Also visible without the panels. */
function ActiveCharacter() {
  const name = useBoardSandboxStore(
    ({ simulation, activeCharacter }) => simulation.characters[activeCharacter].name,
  );
  const slot = useBoardSandboxStore(activeSlot);
  return (
    <p
      role="status"
      aria-label="Active character"
      className="rounded-lg bg-background/90 px-3 py-1 text-sm whitespace-nowrap"
    >
      {name}, controlled by Player {slot}
    </p>
  );
}

function BoardSection() {
  const fixture = useBoardSandboxStore((state) => state.fixture);
  const sightRadius = useBoardSandboxStore((state) => state.simulation.sightRadius);
  const view = useBoardSandboxStore((state) => state.view);
  const { chooseFixture, setSightRadius, resetBoard, resetExploration, updateView } =
    useBoardSandboxStore.getState();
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
      <Choice
        label="Sight radius"
        options={SIGHT_RADII}
        value={sightRadius}
        onChange={setSightRadius}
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
      <div className="grid grid-cols-2 gap-2 pt-3">
        <Button variant="outline" onClick={resetBoard}>
          Reset board
        </Button>
        <Button variant="outline" onClick={resetExploration}>
          Reset exploration
        </Button>
      </div>
    </section>
  );
}

function ControlSection() {
  const slot = useBoardSandboxStore(activeSlot);
  const directionMode = useBoardSandboxStore((state) => state.directionMode);
  const { setDirectionMode } = useBoardSandboxStore.getState();
  const isConnected = useInputState(({ assignments, devices }) =>
    devices.some(({ id }) => id === assignments[slot]?.deviceId),
  );
  const mousePlayer = useInputState(mouseSlot);
  return (
    <section aria-label="Control">
      <h2 className="font-medium">Control</h2>
      <StatusRow label="Active input slot" value={`Player ${slot}`} />
      <PlayerDevice label="Active device" slot={slot} />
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
      {mousePlayer !== undefined && mousePlayer !== slot && (
        <p className="pt-3 text-sm">
          The mouse belongs to Player {mousePlayer}, so clicks on the board are ignored while Player{' '}
          {slot} has the active character.
        </p>
      )}
    </section>
  );
}

function HelpSection() {
  return (
    <section aria-label="Help" className="flex flex-col gap-2 text-sm text-muted-foreground">
      <p>
        Mouse: click chooses a destination, &quot;Confirm movement&quot; goes there, drag pans,
        wheel zooms, right or Shift drag rotates. Click the board after using a panel, to give it
        the keyboard back.
      </p>
      <p>
        Keyboard: arrows or WASD move the cursor, Enter chooses and Enter again confirms, Escape
        cancels, P changes to the player&apos;s next character, Space and F zoom, Q and E rotate, M
        resets the camera.
      </p>
      <p>
        Controller: directional pad or left stick moves the cursor, A / Cross chooses and confirms,
        B / Circle cancels, View / Create changes the character, right stick pans, triggers zoom,
        bumpers rotate, Menu / Options resets the camera.
      </p>
    </section>
  );
}
