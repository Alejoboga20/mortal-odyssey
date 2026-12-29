import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { frame } from './review-camera.ts';
import { CHARACTERS, CLIPS, FRAMINGS, ITEMS } from './review-layout.ts';
import { usePhilosopherReviewStore } from './review-store.ts';

/** Development-only page with GR-02 beside the soldier. */
export default function PhilosopherReviewPage() {
  const state = usePhilosopherReviewStore();
  const { update, sample } = state;
  return (
    <main className="absolute inset-y-0 left-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none border-r bg-background p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-medium">Philosopher review</h1>
        <p className="text-sm text-muted-foreground">
          GR-02, approved by the product owner (development only).
        </p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
        <PageLink to="/asset-studio?asset=character-philosopher">Asset Studio</PageLink>
      </header>
      <section aria-label="Philosopher">
        <h2 className="font-medium">Philosopher</h2>
        <Choice
          label="Appearance"
          options={CHARACTERS}
          value={state.character}
          format={(id) => id.replace('character-', '')}
          onChange={(character) => {
            update({ character });
          }}
        />
        <Choice
          label="Primary hand"
          options={ITEMS}
          value={state.item}
          format={(id) => id.replace('weapon-', '')}
          onChange={(item) => {
            update({ item });
          }}
        />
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
          label="Beside the soldier"
          isOn={state.isCompared}
          onChange={(isCompared) => {
            update({ isCompared });
          }}
        />
      </section>
      <section aria-label="Camera">
        <h2 className="font-medium">Camera</h2>
        <Choice
          label="Framing"
          options={FRAMINGS}
          value={state.framing}
          onChange={(framing) => {
            update({ framing });
          }}
        />
        <p className="pt-3 text-sm text-muted-foreground">
          Drag to pan, wheel to zoom, right or Shift drag to rotate.
        </p>
      </section>
      <section aria-label="Rendering">
        <h2 className="font-medium">Rendering</h2>
        <p role="status" aria-label="Models" className="border-b py-2 text-sm">
          Models: {state.status}
        </p>
        <p role="status" aria-label="Right hand" className="border-b py-2 text-sm">
          Right hand: {sample ? `${sample.held}, ${sample.offSocket.toFixed(3)} mm off` : '-'}
        </p>
        <StatusRow label="Frames per second" value={sample ? `${sample.framesPerSecond}` : '-'} />
        <StatusRow label="Draw calls" value={sample ? `${sample.drawCalls}` : '-'} />
        <StatusRow label="Triangles" value={sample ? `${sample.triangles}` : '-'} />
        <p className="pt-2 text-xs break-words text-muted-foreground">{sample?.device}</p>
      </section>
      <Button
        variant="outline"
        onClick={() => {
          frame(state.framing, state.isCompared);
        }}
      >
        Reset camera
      </Button>
    </main>
  );
}
