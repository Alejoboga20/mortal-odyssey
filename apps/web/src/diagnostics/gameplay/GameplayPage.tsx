import { PageLink } from '../../components/PageLink.tsx';
import { StatusRow } from '../../components/StatusRow.tsx';
import { Button } from '../../components/ui/button.tsx';
import { entryText, goalOf, refusalText } from './describe.ts';
import { gameplayCameras } from './gameplay-camera.ts';
import { useGameplayStore } from './gameplay-store.ts';
import {
  CampaignSection,
  EventSection,
  ShortcutSection,
  StageSection,
} from './panels/DiagnosticPanel.tsx';
import { EncounterSection, QuestSection } from './panels/EncounterPanel.tsx';
import { DivineSection, PartySection, RecoverySection } from './panels/PartyPanel.tsx';
import { ConstructionSection, ProposalSection } from './panels/SettlementPanel.tsx';
import {
  CombatantsSection,
  SituationSection,
  TileSection,
  TurnSection,
} from './panels/TurnPanel.tsx';

const PANEL =
  'absolute inset-y-0 flex w-80 flex-col gap-5 overflow-auto overscroll-none bg-background p-4';

/** Development-only page where one campaign holds every gameplay system. Not the game's UI. */
export default function GameplayPage() {
  const arePanelsOpen = useGameplayStore((state) => state.arePanelsOpen);
  const isCombat = useGameplayStore((state) => state.campaign.combat !== null);
  const load = useGameplayStore((state) => state.load.status);
  const { update } = useGameplayStore.getState();
  return (
    <>
      <main className={`${PANEL} left-0 border-r ${arePanelsOpen ? '' : 'hidden'}`}>
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-medium">Gameplay Sandbox</h1>
          <p className="text-sm text-muted-foreground">
            Every gameplay system in one campaign (development only). The content is diagnostic, all
            numbers are provisional, and this is not the interface of the game.
          </p>
          <PageLink to="/">Diagnostics and display settings</PageLink>
          <PageLink to="/board-sandbox">Board Sandbox</PageLink>
        </header>
        <SituationSection />
        <TurnSection />
        <TileSection />
        {isCombat ? <CombatantsSection /> : <EncounterSection />}
        {!isCombat && <ConstructionSection />}
        <ProposalSection />
      </main>
      <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 [&>*]:pointer-events-auto">
        <News />
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => {
              gameplayCameras[isCombat ? 'combat' : 'exploration'].reset();
            }}
          >
            Reset camera
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              update({ arePanelsOpen: !arePanelsOpen });
            }}
          >
            {arePanelsOpen ? 'Hide panels' : 'Show panels'}
          </Button>
        </div>
      </div>
      {arePanelsOpen && (
        <aside aria-label="Systems" className={`${PANEL} right-0 border-l`}>
          <PartySection />
          <RecoverySection />
          <DivineSection />
          <QuestSection />
          <StageSection />
          <CampaignSection />
          <ShortcutSection />
          <EventSection />
          <StatusRow label="3D models" value={load} />
        </aside>
      )}
    </>
  );
}

/** What the last command came to, also without the panels. */
function News() {
  const refusal = useGameplayStore((state) => state.refusal);
  const refusedCommand = useGameplayStore((state) => state.refusedCommand);
  const campaign = useGameplayStore((state) => state.campaign);
  const latest = useGameplayStore(
    ({ reports }) => reports.find(({ entry }) => entry.kind === 'event')?.entry,
  );
  const box = 'max-w-md rounded-lg bg-background/90 px-3 py-1 text-center text-sm';
  if (refusal) {
    return (
      <p role="alert" className={`${box} border border-destructive`}>
        Refused, and nothing changed.{' '}
        {refusalText(refusal, refusedCommand && goalOf(campaign, refusedCommand))}
      </p>
    );
  }
  if (latest?.kind !== 'event') return null;
  return (
    <p role="status" aria-label="Latest event" className={box}>
      {entryText(latest.event, campaign)}
    </p>
  );
}
