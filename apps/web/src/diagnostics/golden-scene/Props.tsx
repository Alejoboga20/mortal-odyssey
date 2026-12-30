import { useMemo } from 'react';

import type { ContextScale } from '../../features/board-rendering/context-scale.ts';
import type { BoardModel } from '../../features/board-rendering/index.ts';
import { Instances } from '../../features/board-rendering/scene.ts';
import type { Models } from '../../hooks/use-models.ts';
import { batchProps } from './drawn.ts';
import type { PropPlacement } from './placement.ts';

interface Props {
  models: Models;
  board: BoardModel;
  scales: ContextScale;
  placements: readonly PropPlacement[];
}

/** Trees, ruins and vessels on known tiles, with one draw call per mesh of each model. */
export function Props({ models, board, scales, placements }: Props) {
  const batches = useMemo(
    () => batchProps(models, board, scales, placements),
    [models, board, scales, placements],
  );
  return batches.map(({ mesh, material, matrices }) => (
    <Instances
      key={mesh.uuid}
      geometry={mesh.geometry}
      material={material}
      placements={matrices}
      hasShadow
    />
  ));
}
