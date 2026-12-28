# Asset Studio

A development tool to inspect the [runtime assets](ASSET_PIPELINE.md) exactly as Three.js loads them. It
is not part of the game, and production builds do not contain it.

![Asset Studio](images/asset-studio.png)

Run `pnpm dev` and open `/asset-studio`, or follow the link on the start page. It needs neither the
backend nor PostgreSQL. From another computer use the address described in
[DEVELOPMENT.md](DEVELOPMENT.md#remote-access). `/asset-studio?asset=<id>` opens an asset directly.

## Inspecting an asset

1. **Library** (left): search by name or identifier, filter by category, select. Entries with problems say
   so. "Refresh" reads the manifest and the model again after running the pipeline.
2. **Viewer:** drag to orbit, scroll to zoom, right-drag to pan. "Reset camera" frames the model again.
3. **Information** (right): metadata, validation, geometry, animations and view options.

"Hide panels" gives the whole window to the model.

### Geometry

| Column or section | Meaning                                                           |
| ----------------- | ----------------------------------------------------------------- |
| Manifest          | Measured by the pipeline in the exported file                     |
| Loaded here       | Measured now, in this browser                                     |
| Blender source    | Before the export. [Not comparable](ASSET_PIPELINE.md#statistics) |

The first two must agree. "(differs)" means that the manifest is old, or that the browser loaded something
else. Values that were never measured are shown as "unknown" or "not loaded".

### View

- **Ground grid:** at height 0. The size of a cell adapts to the model and is shown.
- **Axes:** X red, Y green, Z blue. The front of an asset faces +Z, the blue line.
- **Wireframe:** the triangles that are really drawn.
- **Default equipment**, for characters: hangs their items on the sockets. The geometry table leaves
  them out; "Triangles with equipment" is the total.
- **Rotate the model** and **Background**, to judge the silhouette and light or dark materials.

Graphics quality and render scale come from the [display settings](DISPLAY_SYSTEM.md) on the start page.
Low quality has no shadows.

### Animations

Models with animations start playing the first clip. Choose a clip, pause, restart, change the speed and
turn looping off, which stops at the last frame. A clip that moves nothing in the model is reported
instead of offered.

## Review checklist

1. Validation passed, and no geometry value differs.
2. It stands on the grid, upright, with its front towards +Z and a believable size.
3. No holes, flipped faces or flickering while orbiting closely.
4. Materials and smooth or flat shading are as specified.
5. Animations loop without a jump.
6. It matches the asset's specification. This needs a person, or an agent that opened the images.

`pnpm assets:screenshot` takes the same pictures without a screen.

## Architecture

| File                                       | Responsibility                                     |
| ------------------------------------------ | -------------------------------------------------- |
| `components/asset-studio/`                 | Page and panels                                    |
| `scenes/asset-studio/AssetStudioScene.tsx` | Viewer: lights, framing, playback                  |
| `stores/asset-studio-store.ts`             | Shared by both: library, selection, view, playback |
| `services/asset-library.ts`                | Reads and validates the manifest, entry by entry   |
| `models/load-model.ts`, `measure-model.ts` | Loads, measures and disposes a GLB                 |

- It uses the shell, `SceneCanvas` and the graphics settings of every other screen, so there is one WebGL
  context and full screen works.
- Only the selected model is loaded. Each load belongs to the viewer and is not cached, so its geometry,
  materials and textures are freed when another one is selected. A game scene that shows the same model many
  times will need shared loading instead; that is not designed yet.
- It reads no controllers, and changes neither their assignments nor their loop.

## Errors

| Message                               | Meaning                                                         |
| ------------------------------------- | --------------------------------------------------------------- |
| "There is no valid asset manifest"    | Run `pnpm assets:manifest`                                      |
| "... is invalid" in the library       | That manifest entry was left out; the others work               |
| "... does not exist"                  | The GLB is missing. Generate the asset                          |
| "is not a GLB", "could not be parsed" | Damaged file. `pnpm assets:validate` tells more                 |
| "No preview"                          | There is none for the current model. `pnpm assets:preview <id>` |
| "3D rendering is unavailable"         | No WebGL 2. The library and the recorded information still work |

## Limitations

- Lighting is neutral, with generated reflections for metal, and differs from Blender's previews and from
  the [art review scene](art-direction/ART_FOUNDATION.md#review-scene).
- Files are read again only on "Refresh".
- Models with Draco, Meshopt or KTX2 compression cannot be loaded: no decoder is included.
- The panels need a window about 1000 pixels wide. Hide them on smaller ones.
