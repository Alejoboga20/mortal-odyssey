import {
  displaySystem,
  GRAPHICS_QUALITIES,
  RENDER_SCALES,
  UI_SCALES,
  useDisplayPreferences,
} from '../../display/index.ts';
import { FocusableButton, OptionRow, Panel } from '../../game-ui/index.ts';
import { useDisplayState } from '../../hooks/use-display.ts';
import {
  ANIMATION_SPEEDS,
  MOTION_CHOICES,
  usePresentationSettings,
  VOLUMES,
} from '../../settings/presentation.ts';

const percent = (value: number) => `${Math.round(value * 100)}%`;
const VOLUME_ROWS = [
  ['masterVolume', 'Volume'],
  ['effectsVolume', 'Sound effects'],
  ['musicVolume', 'Music (none yet)'],
] as const;

export function SettingsSection() {
  const display = useDisplayPreferences();
  const presentation = usePresentationSettings();
  const isFullscreen = useDisplayState((state) => state.fullscreen !== 'off');
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Display">
        <OptionRow
          id="ui-scale"
          label="Interface scale"
          options={UI_SCALES}
          value={display.uiScale}
          format={percent}
          onChange={(uiScale) => {
            display.update({ uiScale });
          }}
        />
        <OptionRow
          label="Graphics quality"
          options={GRAPHICS_QUALITIES}
          value={display.quality}
          onChange={(quality) => {
            display.update({ quality });
          }}
        />
        <OptionRow
          label="Render scale"
          options={RENDER_SCALES}
          value={display.renderScale}
          format={percent}
          onChange={(renderScale) => {
            display.update({ renderScale });
          }}
        />
        <FocusableButton
          isSelected={isFullscreen}
          onPress={() => void displaySystem.toggleFullscreen()}
        >
          Full screen
        </FocusableButton>
      </Panel>
      <Panel title="Motion and sound">
        <OptionRow
          id="motion"
          label="Motion"
          options={MOTION_CHOICES}
          value={presentation.motion}
          onChange={(motion) => {
            presentation.update({ motion });
          }}
        />
        <OptionRow
          label="Animation speed"
          options={ANIMATION_SPEEDS}
          value={presentation.animationSpeed}
          format={(speed) => `${speed}×`}
          onChange={(animationSpeed) => {
            presentation.update({ animationSpeed });
          }}
        />
        {VOLUME_ROWS.map(([key, label]) => (
          <OptionRow
            key={key}
            label={label}
            options={VOLUMES}
            value={presentation[key]}
            format={percent}
            onChange={(volume) => {
              presentation.update({ [key]: volume });
            }}
          />
        ))}
        <FocusableButton
          onPress={() => {
            display.reset();
            presentation.reset();
          }}
        >
          Reset all settings
        </FocusableButton>
      </Panel>
    </div>
  );
}
