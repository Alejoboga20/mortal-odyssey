import { getPartyCharacter } from '@mortal-odyssey/game-core';

import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import type { BoardModel } from '../../features/board-rendering/index.ts';
import { useInputState } from '../../hooks/use-input.ts';
import {
  activeSlot,
  DIRECTION_MODES,
  useBoardSandboxStore,
  type SandboxView,
} from './board-sandbox-store.ts';
import { fixtureOf } from './diagnostic-game.ts';
import { BOARD_FIXTURES } from './fixtures.ts';
import { DiceSection } from './panels/DiceSection.tsx';
import { range } from './panels/format.ts';
import { CameraSection, RenderingSection, TileSection } from './panels/InspectionSections.tsx';
import { CharacterSection } from './panels/CharacterSection.tsx';
import { eventText, problemText, stepLabel } from './panels/describe-session.ts';
import { EventSection } from './panels/EventSection.tsx';
import { InteractionSection } from './panels/InteractionSection.tsx';
import { InventorySection } from './panels/InventorySection.tsx';
import { PartySection, PlayerDevice } from './panels/PartySection.tsx';
import { SessionSection } from './panels/SessionSection.tsx';
import { StorageSection } from './panels/StorageSection.tsx';
import { TurnSection } from './panels/TurnSection.tsx';
import {
  budgetsOf,
  followActiveCharacter,
  mouseSlot,
  sandboxCamera,
  useSandboxBoard,
} from './sandbox-board.ts';
import { turnStep } from './turn-step.ts';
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
            Gameplay systems working together (development only). Boards, items, places, costs and
            sight are diagnostic, not content or rules of the game.
          </p>
          <PageLink to="/">Diagnostics and display settings</PageLink>
          <PageLink to="/controllers">Controllers</PageLink>
          <PageLink to="/asset-studio">Asset Studio</PageLink>
        </header>
        <PartySection model={model} />
        <ControlSection />
        <EventSection />
        <SessionSection />
        <BoardSection />
        <DiceSection />
        <HelpSection />
      </main>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
        <ActiveCharacter />
        <div className="flex gap-2">
          <NextStep model={model} />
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
          <TurnSection model={model} />
          <InteractionSection />
          <CharacterSection />
          <InventorySection />
          <StorageSection />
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
  const { session } = useBoardSandboxStore((state) => state.game);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const slot = useBoardSandboxStore(activeSlot);
  const problem = useBoardSandboxStore((state) => state.problem);
  const isOffered = useBoardSandboxStore((state) => state.isEndOfTurnOffered);
  // What the latest command came to, also without the panels. Its last event says most.
  const latest = useBoardSandboxStore(({ events }) => events[0]?.event);
  const news = latest && eventText(latest, session);
  const { name } = getPartyCharacter(session.party, id);
  const budgets = budgetsOf(session, id);
  const box = 'rounded-lg bg-background/90 px-3 py-1 text-center text-sm';
  return (
    <>
      {problem && (
        <p role="alert" className={`${box} border border-destructive`}>
          {problemText(problem, session)}
        </p>
      )}
      {news && !problem && (
        <p role="status" aria-label="Latest event" className={box}>
          {news}
        </p>
      )}
      {isOffered && (
        <p className={box}>Confirm again to end the turn, or cancel to go on with it.</p>
      )}
      <p role="status" aria-label="Active character" className={`${box} whitespace-nowrap`}>
        {name}, controlled by Player {slot}
      </p>
      {budgets && (
        <p role="status" aria-label="Points" className={`${box} whitespace-nowrap`}>
          {budgets.movement.remaining} movement, {budgets.action.remaining} action
        </p>
      )}
    </>
  );
}

function NextStep({ model }: { model: BoardModel }) {
  const { session } = useBoardSandboxStore((state) => state.game);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const { advanceTurn } = useBoardSandboxStore.getState();
  const { step, isDue } = turnStep(session, id);
  return (
    <Button
      disabled={!isDue}
      onClick={() => {
        advanceTurn();
        followActiveCharacter(model);
      }}
    >
      {stepLabel(step)}
    </Button>
  );
}

function BoardSection() {
  const fixture = useBoardSandboxStore(({ game }) => fixtureOf(game.setup));
  const sightRadius = useBoardSandboxStore((state) => state.game.sightRadius);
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
        wheel zooms, right or Shift drag rotates. The other actions are buttons. Click the board
        after using a panel, to give it the keyboard back.
      </p>
      <p>
        Keyboard: Enter begins the round and the turn. Then arrows or WASD move the cursor, Enter
        chooses a tile and Enter again goes there. Twice on the own tile, it uses what is there.
        Escape cancels; with nothing selected, Escape and then Enter end the turn. P looks at the
        player&apos;s next character, Space and F zoom, Q and E rotate, M resets the camera.
      </p>
      <p>
        Controller: the same with the directional pad or left stick for the cursor, A / Cross as
        Enter and B / Circle as Escape. View / Create looks at the next character, right stick pans,
        triggers zoom, bumpers rotate, Menu / Options resets the camera.
      </p>
    </section>
  );
}
