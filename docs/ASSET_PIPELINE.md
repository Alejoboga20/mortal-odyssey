# Asset pipeline

Turns Python scripts into 3D models that the browser can load, without opening Blender and without a
desktop. It produces files; the game never needs Blender or Python. The `diagnostics` assets are technical
tests, not game art, and nothing here defines a style: see the
[Art Direction Document](art-direction/ART_DIRECTION_DOCUMENT.md). Shared shapes, materials, the humanoid
rig and its sockets are described in [ART_FOUNDATION.md](art-direction/ART_FOUNDATION.md).

```mermaid
flowchart LR
  definition[definition<br/>.json] --> tools[tools/assets<br/>Node.js]
  generator[generator<br/>.py] --> blender[Blender<br/>headless]
  tools --> blender
  blender --> staging[temporary folder]
  staging -->|only if valid| files[.blend + GLB]
  files --> preview[preview .png]
  files --> manifest[manifest.json]
  manifest --> studio[Asset Studio]
```

## Quick start

```bash
pnpm assets:doctor                  # is Blender usable?
pnpm assets:generate:diagnostics    # .blend, GLB, preview, manifest
pnpm assets:check                   # validate everything
pnpm dev                            # then open /asset-studio
```

## Commands

| Command                            | Blender | Effect                                                                         |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `pnpm assets:doctor`               | yes     | Checks the executable, version, Python, GLB export and folders                 |
| `pnpm assets:generate <id>`        | yes     | Runs generators and updates every file of the asset                            |
| `pnpm assets:generate:diagnostics` | yes     | The same for the diagnostic assets                                             |
| `pnpm assets:export <id>`          | yes     | Exports a `.blend` made by hand. Never changes it                              |
| `pnpm assets:preview <id>`         | yes     | Renders preview and icon again. `--views all` adds front, side, rear, gameplay |
| `pnpm assets:screenshot`           | no      | Pictures of every asset as Three.js renders it. `--grep <id>` for one          |
| `pnpm assets:validate [id]`        | no      | Validates GLB files                                                            |
| `pnpm assets:manifest`             | no      | Rebuilds the manifest                                                          |
| `pnpm assets:check`                | no      | Validates all, and that manifest and files match. Changes nothing. In CI       |
| `pnpm assets list`                 | no      | Registered assets. `pnpm assets --help` explains every option                  |

Several identifiers, `--category <name>` and `--all` also select assets. Only registered assets and the
generators in this repository can run. The exit code is 0 for success, 1 for failure and 2 when the
model succeeded but its preview did not. Builds and `pnpm dev` never run any of this.

## Blender

**Blender 4.5 LTS** is required; 4.5.18 made the committed files. Other versions are refused, because
their exporters give different results. Download it from
[download.blender.org](https://download.blender.org/release/Blender4.5/), not from a distribution's
packages, and compare the checksum.

Ubuntu Server, x86-64. There are no official Linux builds for ARM:

```bash
cd "$(mktemp -d)"
base=https://download.blender.org/release/Blender4.5
curl -fO $base/blender-4.5.18-linux-x64.tar.xz -fO $base/blender-4.5.18.sha256
sha256sum --check --ignore-missing blender-4.5.18.sha256
mkdir -p ~/.local/opt/blender-4.5.18
tar -xf blender-4.5.18-linux-x64.tar.xz -C ~/.local/opt/blender-4.5.18 --strip-components 1
```

Even without a display, Blender links to a few libraries that a server lacks. `ldd` lists them. This
installs them, changes the system and needs `sudo`:

```bash
sudo apt install --no-install-recommends libgl1 libsm6 libxfixes3 libxi6 libxkbcommon0 libxrender1
```

They are only libraries: no desktop, display server or GPU driver.

macOS: open the `.dmg` and copy `Blender.app` to a folder of yours, such as
`~/.local/opt/blender-4.5.18/`.

Then name it in `.env` and run `pnpm assets:doctor`. When it is unset, `blender` from `PATH` is used.

```dotenv
BLENDER_BIN=/home/<user>/.local/opt/blender-4.5.18/blender
# macOS: BLENDER_BIN=/Users/<user>/.local/opt/blender-4.5.18/Blender.app
```

### How it runs

`tools/assets/src/blender.ts` starts one process per job:

```bash
blender --background --factory-startup --offline-mode --disable-autoexec \
  --python-exit-code 1 --python tools/assets/blender/run.py -- '<job as JSON>'
```

- Factory settings and a temporary home folder keep personal settings and add-ons out of the result,
  and the name of your home folder out of `.blend` files.
- Blender writes to a temporary folder. Files are replaced only after the GLB passes validation.
- A Python error becomes exit code 1, shown with the end of Blender's output. `--verbose` shows all.
- Each run may take 300 seconds; change it with `--timeout`.
- Python stays inside `tools/assets/blender` and uses only what Blender includes.

## Files

| Location                                                 | Contents                                       | Written by |
| -------------------------------------------------------- | ---------------------------------------------- | ---------- |
| `assets/source/metadata/<category>/<id>.json`            | Definition: what the asset must be             | People     |
| `assets/source/metadata/<category>/<id>.build.json`      | How the current files were made, with hashes   | Tools      |
| `assets/source/models/<category>/<id>.blend`             | Editable source                                | Tools      |
| `tools/assets/blender/generators/**.py`                  | Generators                                     | People     |
| `apps/web/public/assets/models/<category>/<id>.glb`      | Runtime model                                  | Tools      |
| `apps/web/public/assets/previews/<category>/<id>.png`    | Preview                                        | Tools      |
| `apps/web/public/assets/icons/<category>/<id>.png`       | Inventory icon, if the definition asks for one | Tools      |
| `assets/source/metadata/<category>/<id>.validation.json` | Validation report, for assets under review     | Tools      |
| `tools/assets/blender/rigs/<id>.json`                    | Skeleton and sockets that models share         | People     |
| `apps/web/public/assets/manifest.json`                   | Everything the browser may know                | Tools      |
| `tools/assets/output/`                                   | Images for reviews. Ignored by Git             | Tools      |

`.blend` files made by hand are the exception: they are written by people.

**What to commit:** everything above except `tools/assets/output`, so that the game and CI work without
Blender. Commit all files of an asset together. The `.blend` and GLB of a generated asset are results:
change the generator, never the files. An unchanged asset is not written again, because every saved
`.blend` differs.

Everything in `public/assets` is served to anyone who can open the game, and is copied to production
builds, diagnostic assets included. Never put sources there.

**Large files:** Git keeps every version of a binary. Consider Git LFS when binaries change often or
cloning becomes slow. It is not enabled.

## Creating an asset

1. Write the definition. `id` and `category` are lowercase kebab-case, decide every path and must not
   change later, because code will refer to them.

   ```json
   {
     "id": "example",
     "name": "Example",
     "category": "diagnostics",
     "generator": "diagnostics/example",
     "provenance": { "origin": "generated", "license": "..." },
     "expected": {
       "dimensions": { "x": 1, "y": 2, "z": 1 },
       "placement": "ground",
       "animations": []
     }
   }
   ```

   `dimensions` are in metres with Y up, and may differ by `tolerance` (0.01). `placement` says
   where the origin is: `ground`, `surface` (top of a tile), `grip` (inside a held item) or `free`.
   `budgets` (`maxTriangles`, `maxMaterials`, `maxFileSizeBytes`) replace the provisional limits of the
   category in `tools/assets/src/budgets.ts`. Exceeding one only warns.

   Optional: `parameters`, given to `build()`; `icon`; `equipment`, `attachment` and `expected.rig` for
   characters and what they carry; `expected.landmarks`, parts whose place proves the orientation;
   `preview`, a moment of a clip; `review`, the state of the artistic review, which only people change.
   [ART_FOUNDATION.md](art-direction/ART_FOUNDATION.md#definitions) explains them.

2. Write the generator: a module with a `build()` function that fills an empty scene.

   ```python
   from pipeline import meshes, scene
   from pipeline.materials import material


   def build():
       stone = material("stone", "#a0a0a0")
       root = scene.add("example")
       scene.add("block", meshes.box("block", (1, 1, 2), stone), parent=root)
   ```

3. Run `pnpm assets:generate example` and [review the result](#reviewing).

**Generator rules**

- Take only the `parameters` of the definition, and seed any randomness: the same input must give the same
  GLB.
- Use `scene.add` for objects. Only the `asset` collection is exported, never cameras or lights.
- Give meshes their real size. An object with a scale other than 1 is rejected.
- Prefer `bpy.data` and `bmesh` to `bpy.ops`, which often needs the graphical editor.
- `pipeline/` holds only what several generators need. It is not a modelling framework.

**Made by hand:** put the `.blend` at its path with the objects in a collection named `asset`, leave
`generator` out of the definition, and run `pnpm assets:export <id>`.

**From elsewhere:** put the GLB at its path, with a definition whose [provenance](#licensing) is
`external`, and run `pnpm assets:preview <id>`.

## Conventions

| Topic      | Convention                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------- |
| Units      | 1 unit is 1 metre, everywhere                                                                |
| Up         | Blender +Z, glTF and Three.js +Y                                                             |
| Front      | Blender −Y (its "front" view), glTF and Three.js +Z                                          |
| Right side | +X in both, seen from the front as in Blender                                                |
| Origin     | Where it touches the ground, for things that stand on it. Others: where it is attached       |
| Transforms | Location and rotation may stay on objects. Scale is always 1                                 |
| Hierarchy  | One empty root named after the asset. Group parts that belong or move together               |
| Names      | Kebab-case for objects, meshes, materials and animations, describing the content             |
| Animations | One Blender action per clip, named for what happens: `turn-and-bob`. Loops end as they start |

**Axes are converted once, by Blender's exporter** (`export_yup`): Blender's (x, y, z) becomes
(x, z, −y). Never rotate a model to compensate, in Blender or in React. The expected dimensions and the
red marker of `geometry-test`, which must point to +Z, would reveal a second conversion.

## GLB export

Everything goes into one GLB: geometry, hierarchy, materials, textures and animations, with modifiers
applied. Materials are limited to what glTF supports, essentially the Principled BSDF with images.

**Textures** can be embedded, and validation reports and checks them, but no asset uses one yet. Prefer
PNG or WebP. **Audio** has no pipeline; decide its formats when that work starts.

Not used, until a measured need justifies them: Meshopt or Draco compression, KTX2 textures, instancing
and levels of detail. The first three also need decoders in the browser.

## Validation

Three independent checks, all without Blender:

1. [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator): file structure, references
   such as materials, numbers, embedded images.
2. Loading with the same Three.js `GLTFLoader` as the game, then measuring the result.
3. The definition: dimensions, which also reveal wrong units or orientation, origin, landmarks, skeleton,
   sockets, animations and budgets. And the records: outdated generators, GLB files edited by hand,
   missing previews, icons without transparency, equipment that does not fit its socket.

Errors fail the command, warnings do not. A change to `pipeline/` does not mark assets as outdated; run
`pnpm assets:generate --all` and see what changes. Validation proves that a model works, not that it
looks right.

## Statistics

The manifest holds two sets, because they answer different questions:

- `source`: Blender's vertices, polygons and triangles, before export.
- `runtime`: measured in the GLB after loading it. This is what the graphics card draws. Vertices are more
  than in Blender, since glTF splits them wherever normals, UVs or materials change. `meshCount` counts an
  object once per material.

Polygons are not triangles: never estimate one from the other.

## Previews

Rendered from the exported GLB, not the `.blend`, so they include any export problem. Cycles on the CPU,
512 × 512, 48 samples, a shared studio with a neutral background, three-quarter view, framed
automatically. Characters carry their default equipment. Previews are PNG, not the WebP that the art
direction prefers, because the tools that make them reproducible only handle PNG. This takes a few
seconds and needs no GPU. Eevee needs one, so it is never used.

If rendering fails, the model stays and the manifest has no preview rather than an old one. The Asset
Studio can still show the model.

## Reviewing

The intended loop for people and for AI agents:

1. `pnpm assets:generate <id>`. Read the issues and the statistics, printed as `before -> after`.
2. `pnpm assets:preview <id> --views all`, then open the images whose paths it prints.
3. `pnpm assets:screenshot --grep <id>`, then open `tools/assets/output/<id>/browser.png`.
4. Compare with the specification, change the generator and repeat. `git diff --stat` shows what changed,
   and `git show HEAD:<path>` gives the previous image.
5. Finish with `pnpm assets:check`.

A Blender preview does not prove how a model looks in the game: lighting, tone mapping and materials
differ. The screenshot comes from the real renderer, on the CPU through SwiftShader, so it needs no GPU
or desktop, only `pnpm test:e2e:install` once. Appearance and speed on real hardware still need a person:
open the [Asset Studio](ASSET_STUDIO.md) from another computer.

Only report a visual review when the images were opened. Whether an asset is good is decided by people.

## Licensing

Every definition has a `provenance`:

| Field           | Content                                                                          |
| --------------- | -------------------------------------------------------------------------------- |
| `origin`        | `generated` by this repository, or `external`                                    |
| `license`       | Required. For external assets the exact licence and version, such as `CC-BY-4.0` |
| `author`        | Who made it                                                                      |
| `sourceUrl`     | Required for external assets                                                     |
| `attribution`   | The text that the licence requires                                               |
| `modifications` | List of changes made to an external asset                                        |

- Do not commit anything with unknown terms, or terms that forbid redistribution. The repository itself
  redistributes it.
- Free to download does not mean free to use commercially. Nor does generated: note any tool or input
  that brings its own terms.
- The provenance is part of the public manifest, so that attributions can be shown.

## Tests

| Command                | Needs                 | Covers                                                               |
| ---------------------- | --------------------- | -------------------------------------------------------------------- |
| `pnpm test`            | nothing               | Tools with a simulated Blender; the committed assets                 |
| `pnpm test:blender`    | Blender               | The real pipeline; that generators reproduce the committed GLB files |
| `pnpm test:e2e:assets` | Chromium, no database | The Asset Studio, and every asset in Three.js                        |

CI runs the first, `assets:check`, and the Asset Studio without WebGL. The others are for the machine
where assets are made.

## Troubleshooting

| Symptom                                | Cause and fix                                                      |
| -------------------------------------- | ------------------------------------------------------------------ |
| "Blender was not found"                | Set `BLENDER_BIN` in `.env`                                        |
| `error while loading shared libraries` | Install the [libraries](#blender) above                            |
| "Blender 4.5 LTS is required"          | `BLENDER_BIN` or `PATH` leads to another version                   |
| `UNEXPECTED_DIMENSIONS`                | Wrong size, unit or orientation, or the definition is outdated     |
| `OUTDATED`                             | The generator changed. Generate the asset again                    |
| `WRONG_SOCKET`, `WRONG_REST_POSE`      | The model does not follow its file in `blender/rigs`               |
| `MISPLACED_NODE`, `ORIGIN_OUTSIDE`     | Wrong origin or orientation, or an outdated landmark               |
| `MODIFIED_GLB`                         | The GLB was changed by something else. Generate or export it again |
| "manifest.json does not match"         | `pnpm assets:manifest`                                             |
| "belongs to no registered asset"       | Remove the file, or write its definition                           |
| An object is missing in the GLB        | It is not in the `asset` collection. Create it with `scene.add`    |
| A run is stopped after 300 s           | `--timeout`, or fewer details                                      |
