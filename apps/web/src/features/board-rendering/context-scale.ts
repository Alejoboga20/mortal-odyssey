/**
 * Sizes of models relative to their real size, by context: see "Dual visual scale" in the Art Direction
 * Document. The same files serve both. A person keeps the same size on a tile, and what stands around
 * changes: on the map a temple is a landmark on one tile, in a fight a column towers over everyone.
 *
 * Choices of the context, never repairs of a model, and nothing about distances or rules. Provisional.
 */
export interface ContextScale {
  /** People and creatures, with what they carry. */
  readonly figure: number;
  readonly building: number;
  /** Architecture made at walking size, such as `architecture-doric-kit`. */
  readonly architecture: number;
  /** Trees are made at the size of the map, not at their real size. */
  readonly tree: number;
  /** Things that stand on the ground. Enlarged on the map to stay recognizable. */
  readonly prop: number;
}

export const CONTEXT_SCALES = {
  exploration: { figure: 0.62, building: 0.62, architecture: 0.32, tree: 1, prop: 0.7 },
  combat: { figure: 0.62, building: 0.62, architecture: 0.62, tree: 3.4, prop: 0.62 },
} as const satisfies Record<string, ContextScale>;

export type VisualContext = keyof typeof CONTEXT_SCALES;
