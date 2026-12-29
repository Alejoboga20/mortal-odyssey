/**
 * Provisional limits per category, from docs/art-direction/ART_DIRECTION_DOCUMENT.md, section 10.
 * A definition may replace the upper limits with `budgets`. Exceeding one is a warning, which the
 * tests do not accept for committed assets.
 */
export interface Budget {
  /** Upper end of the range to aim for, and the initial upper limit. */
  readonly triangles: { readonly target: number; readonly limit: number };
  readonly materials: number;
}

export const CATEGORY_BUDGETS: Readonly<Record<string, Budget>> = {
  // The row "equipped human": the model alone is checked against it, and so is the total.
  characters: { triangles: { target: 7000, limit: 10_000 }, materials: 6 },
  // The row "mythological boss", also together with its equipment.
  creatures: { triangles: { target: 12_000, limit: 20_000 }, materials: 6 },
  weapons: { triangles: { target: 600, limit: 1000 }, materials: 3 },
  // The document has no row for helmets and shields. Provisional: as weapons, with more to show.
  armor: { triangles: { target: 1000, limit: 1200 }, materials: 3 },
  items: { triangles: { target: 300, limit: 600 }, materials: 2 },
  // Surface, base and decoration together: a base of 300 and three rocks or bushes of 150.
  terrain: { triangles: { target: 600, limit: 750 }, materials: 2 },
  // The rows "Tree" and "Vegetation".
  vegetation: { triangles: { target: 500, limit: 800 }, materials: 2 },
  // The row "ordinary building". A temple may have 8,000 triangles, which its definition says.
  buildings: { triangles: { target: 2500, limit: 4000 }, materials: 5 },
};
