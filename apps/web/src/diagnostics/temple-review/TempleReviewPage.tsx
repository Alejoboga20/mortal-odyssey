import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { frame } from './temple-camera.ts';
import { BOARD_SCALE, LAYOUTS, TEMPLES } from './temple-layout.ts';
import { FRAMINGS, useTempleReviewStore } from './temple-review-store.ts';

/** Development-only page to judge the temple (GR-05) on real terrain. */
export default function TempleReviewPage() {
  const state = useTempleReviewStore();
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
        <h1 className="text-xl font-medium">Temple review</h1>
        <p className="text-sm text-muted-foreground">
          GR-05 (development only). The product owner approved the temples. Nothing here is a rule
          of the game.
        </p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
        <PageLink to={`/asset-studio?asset=${state.temple}`}>Asset Studio</PageLink>
      </header>
      <section aria-label="Temple">
        <h2 className="font-medium">Temple</h2>
        <Choice
          label="Layout"
          options={LAYOUTS}
          value={state.layout}
          onChange={(layout) => {
            update({ layout });
          }}
        />
        {state.layout === 'single' && (
          <Choice
            label="Variant"
            options={TEMPLES}
            value={state.temple}
            format={(id) => id.replace('building-temple-', '')}
            onChange={(temple) => {
              update({ temple });
            }}
          />
        )}
        <Toggle
          label="Ornaments"
          isOn={state.hasOrnaments}
          onChange={(hasOrnaments) => {
            update({ hasOrnaments });
          }}
        />
        <Toggle
          label="Soldier"
          isOn={state.hasSoldier}
          onChange={(hasSoldier) => {
            update({ hasSoldier });
          }}
        />
        <StatusRow label="Scale on the board" value={String(BOARD_SCALE)} />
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
