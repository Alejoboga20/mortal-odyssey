import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { frame } from './forest-camera.ts';
import { FRAMINGS, TURNS, useForestReviewStore } from './forest-review-store.ts';

/** Development-only page with the approved forest tiles (GR-04) next to the plains. */
export default function ForestReviewPage() {
  const { update, sample, ...state } = useForestReviewStore();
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
        <h1 className="text-xl font-medium">Forest review</h1>
        <p className="text-sm text-muted-foreground">
          GR-04 on a terrain fixture, approved by the product owner (development only).
        </p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
        <PageLink to="/asset-studio?asset=terrain-forest-001">Asset Studio</PageLink>
      </header>
      <section aria-label="Board">
        <h2 className="font-medium">Board</h2>
        <Toggle
          label="Soldier"
          isOn={state.hasSoldier}
          onChange={(hasSoldier) => {
            update({ hasSoldier });
          }}
        />
        <Toggle
          label="Selection indicator"
          isOn={state.isSelected}
          onChange={(isSelected) => {
            update({ isSelected });
          }}
        />
        <Toggle
          label="Movement overlays"
          isOn={state.hasMovement}
          onChange={(hasMovement) => {
            update({ hasMovement });
          }}
        />
        <Toggle
          label="Partly explored"
          isOn={state.hasFog}
          onChange={(hasFog) => {
            update({ hasFog });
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
        <Choice
          label="Turn"
          options={TURNS}
          value={state.turn}
          format={(turn) => `${turn * 60}°`}
          onChange={(turn) => {
            update({ turn });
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
            frame(state.framing, state.turn);
          }}
        >
          Reset camera
        </Button>
      </div>
    </main>
  );
}
