/**
 * Everything a screen of the game may use. Import from here only, and read docs/ui-ux/UI_FOUNDATION.md
 * first. What a screen needs beyond it belongs here too, so that the next screen finds it.
 */
export { GameScreen, type GameScreenProps } from './layout/GameScreen.tsx';
export { HudLayout } from './layout/HudLayout.tsx';
export { Modal, type ModalProps } from './layout/Modal.tsx';
export { Overlay } from './layout/Overlay.tsx';
export { Panel, type PanelProps } from './layout/Panel.tsx';
export { ScreenHeader } from './layout/ScreenHeader.tsx';
export { ScrollableText, ScrollRegion } from './layout/ScrollRegion.tsx';

export type { Direction, UiCommand } from './navigation/commands.ts';
export { useScope } from './navigation/contexts.ts';
export { FocusRegion } from './navigation/FocusRegion.tsx';
export { FocusScope, type FocusScopeProps } from './navigation/FocusScope.tsx';
export {
  navigation,
  type CursorMode,
  type Neighbors,
  type Press,
  type ScopeOwner,
} from './navigation/navigation-system.ts';
export { useFocusable, type FocusableOptions } from './navigation/use-focusable.ts';
export { useCommand, useNavigationState } from './navigation/use-navigation.ts';

export { ControllerHint } from './hints/ControllerHint.tsx';
export { HintBar, type Hint } from './hints/HintBar.tsx';

export { ActionBar, type BarAction } from './controls/ActionBar.tsx';
export { FocusableButton, type FocusableButtonProps } from './controls/FocusableButton.tsx';
export { FocusableCard, type FocusableCardProps } from './controls/FocusableCard.tsx';
export { FocusableGrid } from './controls/FocusableGrid.tsx';
export { OptionRow } from './controls/OptionRow.tsx';
export { ScrollableList } from './controls/ScrollableList.tsx';
export { Tabs, type Tab } from './controls/Tabs.tsx';

export { Icon, type IconName } from './icons/Icon.tsx';

export { CharacterCard, type CharacterView } from './character/CharacterCard.tsx';
export { ActionPoints, HealthBar, MovementPoints } from './character/Meters.tsx';
export { PartyStrip } from './character/PartyStrip.tsx';
export { PlayerIndicator } from './character/PlayerIndicator.tsx';
export { StatusIndicator, type StatusView } from './character/StatusIndicator.tsx';

export type { ItemView } from './inventory/item-view.ts';
export { ItemComparison, type ComparedValue } from './inventory/ItemComparison.tsx';
export { ItemDetails } from './inventory/ItemDetails.tsx';
export { ItemGrid, type SlotView } from './inventory/ItemGrid.tsx';
export { ItemSlot } from './inventory/ItemSlot.tsx';

export { ChoiceCard, type ChoiceView } from './narrative/ChoiceCard.tsx';
export { EncounterCard } from './narrative/EncounterCard.tsx';
export { OutcomeDisplay } from './narrative/OutcomeDisplay.tsx';
export { QuestEntry, type QuestView } from './narrative/QuestEntry.tsx';
export { useRollPresentation, type RollPhase } from './narrative/roll-presentation.ts';
export { RollBreakdown, type RollView } from './narrative/RollBreakdown.tsx';

export { DeityCard, FavorMeter, WrathWarning, type DeityView } from './settlement/Divine.tsx';
export {
  BuildingCard,
  RecipeCard,
  type BuildingView,
  type RecipeView,
} from './settlement/ProjectCards.tsx';
export { ResourceCost, type CostView } from './settlement/ResourceCost.tsx';

export {
  CollectiveApproval,
  type CollectiveApprovalProps,
  type VoteParticipant,
} from './multiplayer/CollectiveApproval.tsx';
export { ReadyState, type ReadyPlayer } from './multiplayer/ReadyState.tsx';

export { ConfirmationDialog } from './feedback/ConfirmationDialog.tsx';
export {
  ErrorMessage,
  Notification,
  NotificationList,
  type NotificationView,
} from './feedback/Messages.tsx';
