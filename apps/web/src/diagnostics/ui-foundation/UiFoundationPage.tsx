import { useState } from 'react';

import { emitFeedback } from '../../audio/feedback.ts';
import {
  GameScreen,
  NotificationList,
  ScreenHeader,
  ScrollRegion,
  Tabs,
  type Hint,
  type NotificationView,
  type Tab,
} from '../../game-ui/index.ts';
import { navigate } from '../../hooks/use-pathname.ts';
import { ControlsSection } from './ControlsSection.tsx';
import { FoundationsSection } from './FoundationsSection.tsx';
import { InventorySection } from './InventorySection.tsx';
import { PartySection } from './PartySection.tsx';
import { PlayersSection } from './PlayersSection.tsx';
import { SettingsSection } from './SettingsSection.tsx';
import { SettlementSection } from './SettlementSection.tsx';
import { StorySection } from './StorySection.tsx';

const TABS = [
  { id: 'foundations', label: 'Foundations' },
  { id: 'controls', label: 'Controls' },
  { id: 'party', label: 'Party' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'story', label: 'Story' },
  { id: 'settlement', label: 'Settlement' },
  { id: 'players', label: 'Players' },
  { id: 'settings', label: 'Settings' },
] as const satisfies readonly Tab<string>[];
type Section = (typeof TABS)[number]['id'];

const HINTS: readonly Hint[] = [
  { subject: 'navigate', label: 'Move' },
  { subject: 'confirm', label: 'Choose' },
  { subject: 'cancel', label: 'Start page' },
];
const NEWS_MS = 4000;

/**
 * Development-only page with every part of the game's interface foundation, on invented values. No screen of
 * the game, and no place to try rules: that is the Board Sandbox.
 */
export default function UiFoundationPage() {
  const [section, setSection] = useState<Section>('foundations');
  const [news, setNews] = useState<readonly NotificationView[]>([]);
  const addNews = (text: string) => {
    const id = `${performance.now()}`;
    setNews((previous) => [...previous.slice(-2), { id, text }]);
    emitFeedback('notify');
    setTimeout(() => {
      setNews((previous) => previous.filter((each) => each.id !== id));
    }, NEWS_MS);
  };

  return (
    <GameScreen
      id="ui-foundation"
      hints={HINTS}
      onCancel={() => {
        navigate('/');
      }}
      header={
        <ScreenHeader
          title="UI Foundation"
          description="Development only. Invented values, no rules."
        >
          <Tabs label="Sections" tabs={TABS} selected={section} onSelect={setSection} />
        </ScreenHeader>
      }
    >
      {/* A new element for each section, so that it starts at its top. */}
      <ScrollRegion key={section} className="size-full px-(--screen-margin)! py-6!">
        {section === 'foundations' && <FoundationsSection />}
        {section === 'controls' && <ControlsSection onNews={addNews} />}
        {section === 'party' && <PartySection onNews={addNews} />}
        {section === 'inventory' && <InventorySection onNews={addNews} />}
        {section === 'story' && <StorySection />}
        {section === 'settlement' && <SettlementSection onNews={addNews} />}
        {section === 'players' && <PlayersSection />}
        {section === 'settings' && <SettingsSection />}
      </ScrollRegion>
      <NotificationList notifications={news} />
    </GameScreen>
  );
}
