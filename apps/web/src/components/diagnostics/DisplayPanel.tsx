import { useEffect, useState } from 'react';

import {
  displaySystem,
  GRAPHICS_QUALITIES,
  RENDER_SCALES,
  UI_SCALES,
  useDisplayPreferences,
  type Size,
} from '../../display/index.ts';
import { useDisplayState } from '../../hooks/use-display.ts';
import { isWebGL2Available } from '../../lib/webgl.ts';
import { promptInstallation, usePwaStore } from '../../pwa/index.ts';
import { StatusRow } from '../StatusRow.tsx';
import { Button } from '../ui/button.tsx';

const INSTALLATION = {
  unknown: 'not offered by the browser',
  available: 'available',
  installed: 'installed just now',
};

const formatSize = ({ width, height }: Size) => `${width} × ${height}`;
const formatPercent = (value: number) => `${value * 100}%`;

/** This application registers none, so any found here belongs to something else. */
function useServiceWorkerStatus(): string {
  const isAvailable = 'serviceWorker' in navigator;
  const [status, setStatus] = useState(isAvailable ? 'checking' : 'unavailable on this origin');
  useEffect(() => {
    if (!isAvailable) return;
    navigator.serviceWorker.getRegistration().then(
      (registration) => {
        setStatus(registration ? 'unexpected registration' : 'none, as intended');
      },
      () => {
        setStatus('unknown');
      },
    );
  }, [isAvailable]);
  return status;
}

export function DisplayPanel() {
  const display = useDisplayState((state) => state);
  const preferences = useDisplayPreferences();
  const installation = usePwaStore((state) => state.installation);
  const serviceWorker = useServiceWorkerStatus();
  const [hasWebGL] = useState(isWebGL2Available);

  return (
    <>
      <section aria-label="Application window">
        <h2 className="font-medium">Application window</h2>
        <StatusRow label="Window" value={display.windowKind} />
        <StatusRow
          label="Fullscreen support"
          value={display.isFullscreenAvailable ? 'available' : 'unavailable'}
        />
        <StatusRow label="Fullscreen" value={display.fullscreen} />
        <StatusRow label="Secure context" value={window.isSecureContext ? 'yes' : 'no'} />
        <StatusRow label="Installation" value={INSTALLATION[installation]} />
        <StatusRow label="Service worker" value={serviceWorker} />
        <div className="flex flex-wrap gap-2 pt-3">
          <Button
            variant="outline"
            disabled={display.fullscreen !== 'off'}
            onClick={() => void displaySystem.enterFullscreen()}
          >
            Enter fullscreen
          </Button>
          <Button
            variant="outline"
            disabled={display.fullscreen === 'off'}
            onClick={() => void displaySystem.exitFullscreen()}
          >
            Exit fullscreen
          </Button>
          <Button
            variant="outline"
            disabled={installation !== 'available'}
            onClick={() => void promptInstallation()}
          >
            Install application
          </Button>
        </div>
      </section>

      <section aria-label="Display">
        <h2 className="font-medium">Display</h2>
        <StatusRow label="Viewport" value={formatSize(display.viewport)} />
        <StatusRow label="Device pixel ratio" value={display.devicePixelRatio.toFixed(2)} />
        <StatusRow
          label="Rendering resolution"
          value={display.renderResolution ? formatSize(display.renderResolution) : 'none'}
        />
        <StatusRow label="WebGL 2" value={hasWebGL ? 'available' : 'unavailable'} />
        <Choice
          label="Graphics quality"
          options={GRAPHICS_QUALITIES}
          value={preferences.quality}
          onChange={(quality) => {
            preferences.update({ quality });
          }}
        />
        <Choice
          label="Render scale"
          options={RENDER_SCALES}
          format={formatPercent}
          value={preferences.renderScale}
          onChange={(renderScale) => {
            preferences.update({ renderScale });
          }}
        />
        <Choice
          label="Interface scale"
          options={UI_SCALES}
          format={formatPercent}
          value={preferences.uiScale}
          onChange={(uiScale) => {
            preferences.update({ uiScale });
          }}
        />
        <Button variant="outline" className="mt-3" onClick={preferences.reset}>
          Reset display preferences
        </Button>
      </section>
    </>
  );
}

interface ChoiceProps<T extends string | number> {
  label: string;
  options: readonly T[];
  value: T;
  format?: (option: T) => string;
  onChange: (option: T) => void;
}

function Choice<T extends string | number>({
  label,
  options,
  value,
  format = String,
  onChange,
}: ChoiceProps<T>) {
  return (
    <label className="flex items-center justify-between gap-4 border-b py-2 text-sm">
      {label}
      <select
        className="h-8 rounded-lg border bg-background px-2"
        value={value}
        onChange={(event) => {
          const chosen = options[event.target.selectedIndex];
          if (chosen !== undefined) onChange(chosen);
        }}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {format(option)}
          </option>
        ))}
      </select>
    </label>
  );
}
