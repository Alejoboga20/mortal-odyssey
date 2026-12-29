import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { TOKEN_SCALE } from '../art-review/review-layout.ts';
import { frame } from './creature-review-camera.ts';
import { ARRANGEMENTS, CLIPS } from './creature-review-layout.ts';
import { FRAMINGS, useCreatureReviewStore } from './creature-review-store.ts';

/** Development-only page to judge a creature next to the soldier. */
export default function CreatureReviewPage() {
  const state = useCreatureReviewStore();
  const { update, sample } = state;
  const toggle = (
    <Button
      variant="outline"
      onClick={() => {
        update({ arePanelsOpen: !state.arePanelsOpen });
      }}
    >
      {state.arePanelsOpen ? 'Hide panel' : 'Show panel'}
    </Button>
  );
  if (!state.arePanelsOpen) return <main className="absolute top-3 left-3">{toggle}</main>;
  return (
    <main className="absolute inset-y-0 left-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none border-r bg-background p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-medium">Creature review</h1>
        <p className="text-sm text-muted-foreground">
          GR-06, the Minotaur (development only). Approved by the product owner. Nothing here is a
          rule: neither who stands where, nor how many tiles a creature takes.
        </p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
        <PageLink to="/asset-studio?asset=creature-minotaur">Asset Studio</PageLink>
      </header>
      <section aria-label="Minotaur">
        <h2 className="font-medium">Minotaur</h2>
        <Choice
          label="Clip"
          options={CLIPS}
          value={state.clip}
          onChange={(clip) => {
            update({ clip });
          }}
        />
        <Toggle
          label="Play"
          isOn={state.isPlaying}
          onChange={(isPlaying) => {
            update({ isPlaying });
          }}
        />
        <label className="flex items-center justify-between gap-4 border-b py-2 text-sm">
          Moment, %
          <input
            type="range"
            min={0}
            max={100}
            value={state.moment}
            onChange={(event) => {
              update({ moment: Number(event.target.value), isPlaying: false });
            }}
          />
        </label>
        <Toggle
          label="Axe"
          isOn={state.hasAxe}
          onChange={(hasAxe) => {
            update({ hasAxe });
          }}
        />
      </section>
      <section aria-label="Scene">
        <h2 className="font-medium">Scene</h2>
        <Choice
          label="Soldiers"
          options={ARRANGEMENTS}
          value={state.arrangement}
          onChange={(arrangement) => {
            update({ arrangement });
          }}
        />
        <Choice
          label="Facing"
          options={[0, 1, 2, 3, 4, 5]}
          format={(facing) => `${facing * 60}°`}
          value={state.facing}
          onChange={(facing) => {
            update({ facing });
          }}
        />
        <Choice
          label="Framing"
          options={FRAMINGS}
          value={state.framing}
          onChange={(framing) => {
            update({ framing });
          }}
        />
        <Toggle
          label="Indicators on the ground"
          isOn={state.hasOverlays}
          onChange={(hasOverlays) => {
            update({ hasOverlays });
          }}
        />
        <StatusRow label="Scale on the board" value={String(TOKEN_SCALE)} />
        <p className="pt-3 text-sm text-muted-foreground">
          Drag to pan, wheel to zoom, right or Shift drag to rotate.
        </p>
      </section>
      <section aria-label="Rendering">
        <h2 className="font-medium">Rendering</h2>
        <p role="status" aria-label="Models" className="border-b py-2 text-sm">
          Models: {state.status}
        </p>
        <StatusRow label="Frames per second" value={sample ? `${sample.framesPerSecond}` : '-'} />
        <StatusRow label="Draw calls" value={sample ? `${sample.drawCalls}` : '-'} />
        <StatusRow label="Triangles" value={sample ? `${sample.triangles}` : '-'} />
      </section>
      <div className="flex gap-2">
        {toggle}
        <Button
          variant="outline"
          onClick={() => {
            frame(state.framing);
          }}
        >
          Reset camera
        </Button>
      </div>
    </main>
  );
}
