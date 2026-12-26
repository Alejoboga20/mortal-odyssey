/**
 * Height of flat overlays above the surface, for a tile of radius 1. Each has its own, so that
 * overlays on one tile never share a plane.
 */
export const OVERLAY_LIFT = {
  reachable: 0.01,
  blocked: 0.02,
  marker: 0.03,
  pathDisc: 0.04,
  path: 0.05,
  selection: 0.06,
  hover: 0.07,
  cursor: 0.08,
} as const;
