import type { ScopeOwner } from '../navigation/navigation-system.ts';
import { ControlGlyph } from './ControlGlyph.tsx';
import { glyphsFor, type HintSubject } from './hint-controls.ts';
import { useHintDevice } from './use-hint-device.ts';

export interface ControllerHintProps {
  subject: HintSubject;
  /** What it does here, in one or two words. Empty where the place says it, as beside tabs. */
  label: string;
  /** Whose controls to show: see `useHintDevice`. */
  owner?: ScopeOwner | undefined;
}

/** "(A) Confirm", with the controls of the device in use. Nothing if that device has no control for it. */
export function ControllerHint({ subject, label, owner }: ControllerHintProps) {
  const glyphs = glyphsFor(subject, useHintDevice(owner));
  if (glyphs.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-2 type-hud whitespace-nowrap">
      <span className="inline-flex items-center gap-1">
        {glyphs.map((glyph) => (
          <ControlGlyph key={glyph.name} glyph={glyph} />
        ))}
      </span>
      {label !== '' && <span>{label}</span>}
    </span>
  );
}
