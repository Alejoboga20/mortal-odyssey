import {
  ChoiceCard,
  EncounterCard,
  FocusableButton,
  FocusableGrid,
  FocusRegion,
  OutcomeDisplay,
  Panel,
  QuestEntry,
  RollBreakdown,
  useRollPresentation,
} from '../../game-ui/index.ts';
import { CHOICES, QUESTS, ROLL } from './fixtures.ts';

export function StorySection() {
  const { phase, start, skip, reset } = useRollPresentation();
  return (
    <div className="flex flex-col gap-6">
      <EncounterCard
        title="The Sphinx of the pass"
        illustration="/assets/previews/buildings/architecture-doric-kit.png"
        narrative="She lies across the only path, chin on her paws, and has clearly been waiting for someone to talk to. “What has four opinions and no plan?” she asks."
      >
        <FocusableGrid label="Choices" columns={3}>
          {CHOICES.map((choice) => (
            <ChoiceCard key={choice.id} choice={choice} onChoose={start} />
          ))}
        </FocusableGrid>
      </EncounterCard>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Roll">
          <RollBreakdown roll={ROLL} phase={phase} />
          <FocusRegion className="flex flex-wrap gap-4">
            <FocusableButton onPress={start}>Show the roll</FocusableButton>
            <FocusableButton
              isDisabled={phase !== 'rolling' && phase !== 'revealed'}
              onPress={skip}
            >
              Skip
            </FocusableButton>
            <FocusableButton onPress={reset}>Start over</FocusableButton>
          </FocusRegion>
          {phase === 'completed' && (
            <OutcomeDisplay
              outcome="success"
              narrative="She laughs, which is worse, and moves one paw."
              consequences={['The pass is open', '2 herbs did not fit and stay at the pass']}
            />
          )}
        </Panel>
        <Panel title="Other outcomes" surface="paper">
          <OutcomeDisplay outcome="critical-success" narrative="She asks for your autograph." />
          <OutcomeDisplay outcome="partial-success" narrative="You may pass. Your lunch may not." />
          <OutcomeDisplay outcome="failure" narrative="She has heard that one before." />
          <OutcomeDisplay outcome="critical-failure" narrative="She takes it personally." />
        </Panel>
        {QUESTS.map((quest) => (
          <Panel key={quest.title} surface="paper">
            <QuestEntry quest={quest} />
          </Panel>
        ))}
      </div>
    </div>
  );
}
