import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { FRAMINGS, useArtReviewStore } from './art-review-store.ts';
import { frame } from './review-camera.ts';
import { ATTACKS, CLIPS, PRIMARY_ITEMS, TOKEN_SCALE } from './review-layout.ts';

/** Development-only page with the approved assets of the first quality gate. */
export default function ArtReviewPage() {
  const state = useArtReviewStore();
  const { update, hold, sample } = state;
  const attack = ATTACKS[state.primary];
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
        <h1 className="text-xl font-medium">Art review</h1>
        <p className="text-sm text-muted-foreground">
          First quality gate, approved by the product owner (development only).
        </p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
        <PageLink to="/asset-studio?asset=character-soldier">Asset Studio</PageLink>
      </header>
      <section aria-label="Soldier">
        <h2 className="font-medium">Soldier</h2>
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
        <Choice
          label="Primary hand"
          options={PRIMARY_ITEMS}
          value={state.primary}
          onChange={hold}
        />
        {attack && (
          <Button
            variant="outline"
            className="my-2 w-full"
            onClick={() => {
              update({ clip: attack, isPlaying: true });
            }}
          >
            Play the attack of this item
          </Button>
        )}
        <Toggle
          label="Shield"
          isOn={state.hasShield}
          onChange={(hasShield) => {
            update({ hasShield });
          }}
        />
        <Toggle
          label="Helmet"
          isOn={state.hasHelmet}
          onChange={(hasHelmet) => {
            update({ hasHelmet });
          }}
        />
        <Toggle
          label="Selection indicator"
          isOn={state.isSelected}
          onChange={(isSelected) => {
            update({ isSelected });
          }}
        />
        <StatusRow label="Scale on the board" value={String(TOKEN_SCALE)} />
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
        <StatusRow label="Frames per second" value={sample ? `${sample.framesPerSecond}` : '-'} />
        <StatusRow label="Draw calls" value={sample ? `${sample.drawCalls}` : '-'} />
        <StatusRow label="Triangles" value={sample ? `${sample.triangles}` : '-'} />
        <p className="pt-2 text-xs break-words text-muted-foreground">{sample?.device}</p>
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
