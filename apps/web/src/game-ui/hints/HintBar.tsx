import type { UiCommand } from '../navigation/commands.ts';
import { navigation, type ScopeOwner } from '../navigation/navigation-system.ts';
import { ControllerHint } from './ControllerHint.tsx';
import type { HintSubject } from './hint-controls.ts';

export interface Hint {
  readonly subject: HintSubject;
  readonly label: string;
}

/** Subjects that only make sense on what has the focus, or that are no command. */
const NOT_CLICKABLE = new Set<HintSubject>([
  'navigate',
  'confirm',
  'left-stick',
  'right-stick',
  'triggers',
]);

/**
 * What the controls do now. Commands can also be clicked, so that the mouse reaches all of them. They are
 * no part of the focus navigation, because a controller has the button itself.
 */
export function HintBar({
  hints,
  owner,
}: {
  hints: readonly Hint[];
  owner?: ScopeOwner | undefined;
}) {
  return (
    <ul aria-label="Controls" className="flex flex-wrap items-center gap-x-8 gap-y-2">
      {hints.map(({ subject, label }) => {
        const hint = <ControllerHint subject={subject} label={label} owner={owner} />;
        return (
          <li key={subject} className="flex items-center">
            {NOT_CLICKABLE.has(subject) ? (
              hint
            ) : (
              <button
                type="button"
                tabIndex={-1}
                className="flex items-center rounded-control px-1 hover:bg-(--ui-control-hover)"
                onClick={() => {
                  navigation.clickCommand(subject as UiCommand);
                }}
              >
                {hint}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
