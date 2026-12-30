# 14. Fog and occlusion live in the materials of the board

Status: accepted (2026-12-30). The product owner approved the scene that uses it, GR-09, on that day.

## Context

The Golden Scene (GR-09) needs soft fog of war, and scenery that does not hide characters. Tiles and trees are
instanced, and equal materials are shared, so changing a material fades every tree at once. The fog must not reveal
what a player does not know, and there is no budget for post-processing.

## Decision

- What a player does not know is left out before rendering, from the filtered view of `game-core`. Fog is only decoration.
- `BoardEffects` holds one set of uniforms per scene: a small texture of what is explored, and an upright capsule around
  each shown character. `onBeforeCompile` adds a few lines to the standard materials that read them.
- Scenery in front of a capsule fades with alpha to coverage, so nothing is sorted and no draw call is added.
- The uniform objects live as long as the materials. Another board only changes their values.
- Effects are applied to materials that the scene created, never to those of a loaded file.

Rejected: transparent copies of single trees, because they leave the instances and must be sorted; outlines through
walls, because they need another pass and could reveal hidden characters; volumetric fog and post-processing, because of
their cost; and hiding whole trees or roofs, because the board would jump.

## Consequences

- A change of exploration, camera or character costs a few uniforms.
- The added lines depend on the names of shader chunks in Three.js. Check the Golden Scene after updating it.
- Without antialiasing nothing fades. A pattern of discarded pixels could replace it there, if low quality needs it.
- The Board Sandbox keeps its flat diagnostic fog. Moving it to this one is a separate change.
