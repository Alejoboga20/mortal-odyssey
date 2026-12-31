import { ControllerHint } from '../hints/ControllerHint.tsx';
import { FocusRegion } from '../navigation/FocusRegion.tsx';
import { useFocusable } from '../navigation/use-focusable.ts';
import { useCommand } from '../navigation/use-navigation.ts';

export interface Tab<Id extends string> {
  readonly id: Id;
  readonly label: string;
}

export interface TabsProps<Id extends string> {
  /** Names the row for screen readers. Also the start of the tabs' ids in the scope. */
  label: string;
  tabs: readonly Tab<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
}

/**
 * Changes between parts of a screen with the shoulder buttons, wherever the focus is, or by pressing a tab.
 * The ends are ends: there is no way around from the last to the first. One row per scope.
 */
export function Tabs<Id extends string>({ label, tabs, selected, onSelect }: TabsProps<Id>) {
  const index = tabs.findIndex(({ id }) => id === selected);
  const previous = tabs[index - 1];
  const next = tabs[index + 1];
  useCommand('previousTab', previous && (() => onSelect(previous.id)));
  useCommand('nextTab', next && (() => onSelect(next.id)));
  return (
    <div className="flex items-center gap-3">
      <ControllerHint subject="previousTab" label="" />
      <FocusRegion
        role="tablist"
        aria-label={label}
        enterAt={tabFocusId(label, selected)}
        className="flex flex-wrap gap-2"
      >
        {tabs.map((tab) => (
          <TabButton
            key={tab.id}
            focusId={tabFocusId(label, tab.id)}
            label={tab.label}
            isSelected={tab.id === selected}
            onSelect={() => {
              onSelect(tab.id);
            }}
          />
        ))}
      </FocusRegion>
      <ControllerHint subject="nextTab" label="" />
    </div>
  );
}

const tabFocusId = (label: string, id: string) => `${label}: ${id}`;

function TabButton({
  focusId,
  label,
  isSelected,
  onSelect,
}: {
  focusId: string;
  label: string;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { ref, props } = useFocusable<HTMLButtonElement>({ id: focusId, onPress: onSelect });
  return (
    <button
      ref={ref}
      {...props}
      type="button"
      role="tab"
      aria-selected={isSelected}
      className={`focus-frame rounded-control border-b-4 px-4 py-2 type-hud ${
        isSelected
          ? 'border-bronze bg-elevated text-ivory'
          : 'border-transparent text-content-muted'
      }`}
    >
      {label}
    </button>
  );
}
