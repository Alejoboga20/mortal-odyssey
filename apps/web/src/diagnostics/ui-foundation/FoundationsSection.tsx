import { ControllerHint, Panel } from '../../game-ui/index.ts';

const TYPE = [
  ['type-title', 'Main title, 56 px'],
  ['type-screen', 'Screen title, 36 px'],
  ['type-panel', 'Panel title, 26 px'],
  ['type-body', 'Body text, 20 px. The road to Delphi is long, and the goat has opinions.'],
  ['type-control', 'Buttons, 22 px'],
  ['type-secondary', 'Secondary text, 17 px'],
  ['type-hud numeric', 'HUD, 18 px: 0123456789'],
] as const;

// Written out, because Tailwind only finds complete class names.
const COLORS = [
  ['canvas', 'bg-canvas'],
  ['panel', 'bg-panel'],
  ['elevated', 'bg-elevated'],
  ['line', 'bg-line'],
  ['ivory', 'bg-ivory'],
  ['bronze', 'bg-bronze'],
  ['gold', 'bg-gold'],
  ['health', 'bg-health'],
  ['movement', 'bg-movement'],
  ['action', 'bg-action'],
  ['success', 'bg-success'],
  ['divine', 'bg-divine'],
  ['curse', 'bg-curse'],
  ['danger', 'bg-danger'],
  ['disabled', 'bg-disabled'],
  ['paper', 'bg-paper'],
  ['paper-inset', 'bg-paper-inset'],
  ['ink', 'bg-ink'],
  ['ornament', 'bg-ornament'],
] as const;

const TEXT_COLORS = [
  ['content', 'text-content'],
  ['content-muted', 'text-content-muted'],
  ['accent-text', 'text-accent-text'],
  ['health-text', 'text-health-text'],
  ['movement-text', 'text-movement-text'],
  ['action-text', 'text-action-text'],
  ['success-text', 'text-success-text'],
  ['divine-text', 'text-divine-text'],
  ['curse-text', 'text-curse-text'],
  ['danger-text', 'text-danger-text'],
  ['disabled-text', 'text-disabled-text'],
] as const;

export function FoundationsSection() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Typography">
        {TYPE.map(([className, text]) => (
          <p key={className} className={className}>
            {text}
          </p>
        ))}
      </Panel>
      <Panel title="Controls of the device in use">
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <ControllerHint subject="navigate" label="Move" />
          <ControllerHint subject="confirm" label="Confirm" />
          <ControllerHint subject="cancel" label="Back" />
          <ControllerHint subject="context" label="More" />
          <ControllerHint subject="inventory" label="Inventory" />
          <ControllerHint subject="previousTab" label="Previous" />
          <ControllerHint subject="nextTab" label="Next" />
          <ControllerHint subject="triggers" label="Zoom" />
          <ControllerHint subject="right-stick" label="Look" />
          <ControllerHint subject="overview" label="Overview" />
          <ControllerHint subject="pause" label="Pause" />
        </div>
        <p className="type-secondary text-content-muted">
          Press a key or a controller’s button, and they follow.
        </p>
      </Panel>
      <Panel title="Palette">
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {COLORS.map(([name, className]) => (
            <li key={name} className="type-secondary">
              <span
                className={`block h-12 rounded-control border border-control-line ${className}`}
              />
              {name}
            </li>
          ))}
        </ul>
      </Panel>
      <div className="grid gap-6 sm:grid-cols-2">
        <Panel title="Text on dark">
          <TextColors />
        </Panel>
        <Panel title="Text on paper" surface="paper">
          <TextColors />
        </Panel>
      </div>
    </div>
  );
}

const TextColors = () => (
  <ul className="flex flex-col gap-1 type-hud">
    {TEXT_COLORS.map(([name, className]) => (
      <li key={name} className={className}>
        {name}
      </li>
    ))}
  </ul>
);
