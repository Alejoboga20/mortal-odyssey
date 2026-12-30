import { Toggle } from '../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../components/Choice.tsx';
import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { CONTEXT_SCALES } from '../../features/board-rendering/context-scale.ts';
import { ATMOSPHERE_IDS } from '../../scenes/lighting/atmospheres.ts';
import { STAGES, STANDINGS } from './exploration-layout.ts';
import {
  ACTIONS,
  FIGURES,
  membersOf,
  PHILOSOPHER_ITEMS,
  SOLDIER_WEAPONS,
  type FigureId,
} from './figures.ts';
import { FRAMINGS, TEMPLES, useGoldenSceneStore } from './golden-scene-store.ts';

const MODES = ['exploration', 'combat'] as const;
const PARTY_SIZES = ['pair', 'four'] as const;
const TURNS = [0, 1, 2, 3, 4, 5] as const;
const withoutPrefix = (id: string) => id.replace(/^(weapon|building)-/, '');

/** Development-only page with the integrated reference scene (GR-09). */
export default function GoldenScenePage() {
  const state = useGoldenSceneStore();
  const { update, frameBy, sample, load } = state;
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

  /** For controls whose value is a field of the store with the same type. */
  const set =
    <K extends keyof typeof state>(key: K) =>
    (value: (typeof state)[K]) => {
      update({ [key]: value });
    };
  const figures: readonly FigureId[] = [...membersOf(state.party), 'minotaur'];
  return (
    <main className="absolute inset-y-0 left-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none border-r bg-background p-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-medium">Golden Scene</h1>
        <p className="text-sm text-muted-foreground">
          GR-09, approved by the product owner (development only). Everything here is a visual
          fixture. Nothing is a rule of the game.
        </p>
        <PageLink to="/">Diagnostics and display settings</PageLink>
      </header>
      <section aria-label="Scene">
        <h2 className="font-medium">Scene</h2>
        <Choice
          label="Mode"
          options={MODES}
          value={state.mode}
          onChange={(mode) => {
            frameBy(mode === 'combat' ? 'combat overview' : 'exploration overview');
          }}
        />
        <Choice label="Camera" options={FRAMINGS} value={state.framing} onChange={frameBy} />
        <Choice
          label="Camera turn"
          options={TURNS}
          value={state.turn as (typeof TURNS)[number]}
          format={(turn) => `${turn * 60}°`}
          onChange={set('turn')}
        />
        <Choice
          label="Atmosphere"
          options={ATMOSPHERE_IDS}
          value={state.atmosphere}
          format={(id) => (id === 'divine-storm' ? 'divine storm (fixture)' : 'mediterranean day')}
          onChange={set('atmosphere')}
        />
        <StatusRow
          label="Trees, relative to people"
          value={`${CONTEXT_SCALES[state.mode].tree} ×`}
        />
      </section>
      <section aria-label="Exploration">
        <h2 className="font-medium">Exploration board</h2>
        <Choice label="Fog" options={STAGES} value={state.stage} onChange={set('stage')} />
        <Choice
          label="Soldier stands"
          options={STANDINGS}
          value={state.standing}
          onChange={set('standing')}
        />
        <Choice
          label="Temple"
          options={TEMPLES}
          value={state.temple}
          format={(id) => id.replace('building-temple-', '')}
          onChange={set('temple')}
        />
      </section>
      <section aria-label="Characters">
        <h2 className="font-medium">Characters</h2>
        <Choice label="Party" options={PARTY_SIZES} value={state.party} onChange={set('party')} />
        <Choice
          label="Selected"
          options={figures}
          value={state.selected}
          format={(id) => FIGURES[id].name}
          onChange={set('selected')}
        />
        <Toggle
          label="Fade what covers characters"
          isOn={state.hasOcclusion}
          onChange={set('hasOcclusion')}
        />
        <Toggle label="Indicators" isOn={state.hasIndicators} onChange={set('hasIndicators')} />
        <Toggle label="Movement overlays" isOn={state.hasMovement} onChange={set('hasMovement')} />
        <Choice label="Animation" options={ACTIONS} value={state.action} onChange={set('action')} />
        <Toggle label="Play" isOn={state.isPlaying} onChange={set('isPlaying')} />
        <label className="flex items-center justify-between gap-4 border-b py-2 text-sm">
          Moment, %
          <input
            type="range"
            min={0}
            max={100}
            value={state.moment}
            onChange={(event) => {
              update({ moment: event.target.valueAsNumber, isPlaying: false });
            }}
          />
        </label>
      </section>
      <section aria-label="Equipment">
        <h2 className="font-medium">Equipment</h2>
        <Choice
          label="Soldier"
          options={SOLDIER_WEAPONS}
          value={state.soldierWeapon}
          format={withoutPrefix}
          onChange={set('soldierWeapon')}
        />
        <Toggle label="Shield" isOn={state.hasShield} onChange={set('hasShield')} />
        <Toggle label="Helmet" isOn={state.hasHelmet} onChange={set('hasHelmet')} />
        <Choice
          label="Philosopher"
          options={PHILOSOPHER_ITEMS}
          value={state.philosopherItem}
          format={withoutPrefix}
          onChange={set('philosopherItem')}
        />
        <Toggle label="Axe of the Minotaur" isOn={state.hasAxe} onChange={set('hasAxe')} />
      </section>
      <section aria-label="Rendering">
        <h2 className="font-medium">Rendering</h2>
        <p role="status" aria-label="Models" className="border-b py-2 text-sm">
          Models: {load.status}
        </p>
        <StatusRow
          label="Loaded in"
          value={load.milliseconds ? `${Math.round(load.milliseconds)} ms` : '-'}
        />
        {sample && (
          <>
            <StatusRow label="Frames per second" value={String(sample.framesPerSecond)} />
            <StatusRow
              label="Frame time, median and 95 %"
              value={`${sample.medianMilliseconds.toFixed(1)} / ${sample.slowMilliseconds.toFixed(1)} ms`}
            />
            <StatusRow label="Draw calls" value={String(sample.drawCalls)} />
            <StatusRow label="Triangles" value={String(sample.triangles)} />
            <StatusRow label="Materials" value={String(sample.materials)} />
            <StatusRow label="Shader programs" value={String(sample.programs)} />
            <StatusRow label="Textures" value={String(sample.textures)} />
            <StatusRow label="Geometries" value={String(sample.geometries)} />
            <StatusRow label="Shadow casters" value={String(sample.shadowCasters)} />
            <StatusRow label="Skinned meshes" value={String(sample.skinnedMeshes)} />
            <p className="pt-2 text-xs break-words text-muted-foreground">{sample.device}</p>
          </>
        )}
      </section>
      <div className="flex gap-2">{toggle}</div>
    </main>
  );
}
