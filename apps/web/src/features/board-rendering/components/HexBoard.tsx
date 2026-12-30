import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, type ReactNode } from 'react';

import type { BoardModel } from '../adapters/board-model.ts';
import { CLICK_TOLERANCE } from '../camera/pointer-controls.ts';
import { PLACEHOLDER_DECORATIONS, type DecorationComponent } from '../terrain/decorations.ts';
import { createBoardResources } from '../terrain/resources.ts';
import { Terrain } from '../terrain/Terrain.tsx';
import { resolveTile } from '../terrain/tile-instances.ts';
import type { HexCoordinate } from '../types.ts';
import { BoardContext } from './board-context.ts';

interface Props {
  /** From `createBoardModel`. Keep its identity while the board does not change. */
  model: BoardModel;
  decorations?: Readonly<Record<string, DecorationComponent>>;
  /** Drawn instead of prisms and decorations, such as `ModelTiles`. Made of `Instances` with tiles. */
  terrain?: ReactNode;
  /** The pointer moved to another tile. Null when it left the board. */
  onHover?: (coordinate: HexCoordinate | null) => void;
  /** A tile was clicked, or the space around the board: null. */
  onSelect?: (coordinate: HexCoordinate | null) => void;
  /** Overlays. */
  children?: ReactNode;
}

/** Draws a board and reports what is pointed at. Decides nothing about it. */
export function HexBoard({
  model,
  decorations = PLACEHOLDER_DECORATIONS,
  terrain,
  onHover,
  onSelect,
  children,
}: Props) {
  const resources = useMemo(() => createBoardResources(model.theme), [model.theme]);
  useEffect(
    () => () => {
      resources.dispose();
    },
    [resources],
  );
  const context = useMemo(() => ({ model, resources }), [model, resources]);

  // Only the closest tile counts, not those behind it.
  const findPointedTile = (event: ThreeEvent<MouseEvent>) => {
    const tile = resolveTile(event.object, event.instanceId);
    if (tile) event.stopPropagation();
    return tile;
  };

  return (
    <BoardContext value={context}>
      <group
        onPointerMove={(event) => {
          const tile = findPointedTile(event);
          if (tile) onHover?.(tile.view.coordinate);
        }}
        onPointerOut={() => onHover?.(null)}
        onClick={(event) => {
          // The end of a drag is a click too.
          if (event.delta > CLICK_TOLERANCE) return;
          const tile = findPointedTile(event);
          if (tile) onSelect?.(tile.view.coordinate);
        }}
        onPointerMissed={(event) => {
          if (event.type === 'click') onSelect?.(null);
        }}
      >
        {terrain ?? <Terrain decorations={decorations} />}
      </group>
      {/* Outside the group, so overlays never get in the way of the pointer. */}
      {children}
    </BoardContext>
  );
}
