import { currentBoard, explorationStatus, getHexTile } from '@mortal-odyssey/game-core';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import type { BoardModel } from '../../../features/board-rendering/index.ts';
import { useDisplayState, useGraphicsSettings } from '../../../hooks/use-display.ts';
import { focusTile } from '../board-controls.ts';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { sandboxCamera } from '../sandbox-board.ts';
import { describe, including, NONE } from './format.ts';

const ZOOM_STEP = 1.4;
const COSTS = [0, 1, 2, 3, 4, 5];

/** Describes a tile as far as the current view shows it, and changes the logical board. */
export function TileSection() {
  const hovered = useBoardSandboxStore((state) => state.hovered);
  const cursor = useBoardSandboxStore((state) => state.cursor);
  const selected = useBoardSandboxStore((state) => state.selected);
  const session = useBoardSandboxStore((state) => state.game.session);
  const board = currentBoard(session);
  const { exploration } = session;
  const isWhole = useBoardSandboxStore((state) => state.view.wholeBoard);
  const { changeTile } = useBoardSandboxStore.getState();

  const status = selected ? explorationStatus(exploration, selected) : NONE;
  const isHidden = status === 'unknown' && !isWhole;
  const tile = selected && !isHidden ? getHexTile(board, selected) : undefined;
  const missing = isHidden ? 'unknown' : NONE;
  return (
    <section aria-label="Tile">
      <h2 className="font-medium">Selected tile</h2>
      <StatusRow label="Coordinates" value={describe(selected)} />
      <StatusRow label="Terrain" value={tile?.terrainId ?? missing} />
      <StatusRow label="Elevation" value={tile ? String(tile.elevation) : missing} />
      <StatusRow label="Traversable" value={tile ? (tile.traversable ? 'yes' : 'no') : missing} />
      <StatusRow label="Movement cost" value={tile ? String(tile.movementCost) : missing} />
      <StatusRow label="Exploration status" value={status} />
      <StatusRow label="Cursor" value={describe(cursor)} />
      <StatusRow label="Hovered" value={describe(hovered)} />
      {tile && (
        <div className="flex flex-col gap-2 pt-3">
          <p className="text-sm text-muted-foreground">
            Dynamic traversal test (debug). Changes the board itself; routes and costs follow. An
            open interaction such as the bridge still applies on top.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              changeTile({ coordinate: tile.coordinate, traversable: !tile.traversable });
            }}
          >
            {tile.traversable ? 'Block this tile' : 'Open this tile'}
          </Button>
          <Choice
            label="Cost to enter"
            options={including(COSTS, tile.movementCost)}
            value={tile.movementCost}
            onChange={(movementCost) => {
              changeTile({ coordinate: tile.coordinate, movementCost });
            }}
          />
        </div>
      )}
    </section>
  );
}

export function CameraSection({ model }: { model: BoardModel }) {
  const sample = useBoardSandboxStore((state) => state.sample);
  const selected = useBoardSandboxStore((state) => state.selected);
  const actions: [string, () => void][] = [
    [
      'Rotate left',
      () => {
        sandboxCamera.rotateStep(-1);
      },
    ],
    [
      'Rotate right',
      () => {
        sandboxCamera.rotateStep(1);
      },
    ],
    [
      'Zoom in',
      () => {
        sandboxCamera.zoomBy(ZOOM_STEP);
      },
    ],
    [
      'Zoom out',
      () => {
        sandboxCamera.zoomBy(1 / ZOOM_STEP);
      },
    ],
  ];
  return (
    <section aria-label="Camera">
      <h2 className="font-medium">Camera</h2>
      <StatusRow label="Zoom" value={sample ? `${sample.zoom.toFixed(2)}×` : NONE} />
      <StatusRow label="Rotation" value={sample ? `${sample.azimuthDegrees}°` : NONE} />
      <StatusRow label="Tilt" value={sample ? `${sample.elevationDegrees}°` : NONE} />
      <div className="grid grid-cols-2 gap-2 pt-3">
        {actions.map(([label, onClick]) => (
          <Button key={label} variant="outline" onClick={onClick}>
            {label}
          </Button>
        ))}
        <Button
          variant="outline"
          className="col-span-2"
          disabled={!selected}
          onClick={() => {
            focusTile({ model, camera: sandboxCamera }, selected);
          }}
        >
          Focus selected tile
        </Button>
      </div>
    </section>
  );
}

export function RenderingSection() {
  const sample = useBoardSandboxStore((state) => state.sample);
  const viewport = useDisplayState((state) => state.viewport);
  const resolution = useDisplayState((state) => state.renderResolution);
  const { quality } = useGraphicsSettings();
  const models = useBoardSandboxStore((state) => state.modelStatus);
  const show = (value: number | undefined) =>
    value === undefined ? NONE : value.toLocaleString('en');
  return (
    <section aria-label="Rendering">
      <h2 className="font-medium">Rendering</h2>
      <StatusRow label="Viewport" value={`${viewport.width} × ${viewport.height}`} />
      <StatusRow
        label="Rendering resolution"
        value={resolution ? `${resolution.width} × ${resolution.height}` : NONE}
      />
      <StatusRow label="Graphics quality" value={quality} />
      <StatusRow label="3D models" value={models} />
      <StatusRow label="Tiles" value={show(sample?.tileCount)} />
      <StatusRow label="Draw calls" value={show(sample?.drawCalls)} />
      <StatusRow label="Triangles" value={show(sample?.triangles)} />
      <StatusRow label="Frames per second" value={show(sample?.framesPerSecond)} />
    </section>
  );
}
