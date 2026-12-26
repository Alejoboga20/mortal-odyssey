# 10. Board rendering from plain views, with one instanced mesh per terrain

Status: accepted (2026-12-26)

## Context

The game needs a hexagonal 3D board before its rules, its art and its models exist. The logical board is
being developed separately in `game-core`.

## Decision

- The renderer lives in `apps/web/src/features/board-rendering` and receives plain, serializable views. It
  never sees the board engine, and decides nothing about movement, reachability or exploration.
- One adapter, `createBoardModel`, turns a view into what the scene components use.
- Terrain is drawn with one `InstancedMesh` per kind of terrain and decoration. Exploration is a color per
  instance.
- The camera is a plain TypeScript object, `BoardCameraRig`. The mouse, the input system and buttons all move
  the same one. Drei's controls were not used: they own the camera, know nothing about controllers, and
  cannot be tested without a scene.
- Dragging and the wheel are read from the canvas, as Drei's controls do. Keys and controllers only arrive as
  semantic actions.
- The Board Sandbox and its fixtures are development-only, in `apps/web/src/diagnostics/board`.

## Consequences

- The renderer can be tested without WebGL, except for its pictures.
- Changing the board or its exploration rebuilds the instances. Hovering, selecting and moving the camera do
  not.
- Real models need a decoration component that draws them with instances.
