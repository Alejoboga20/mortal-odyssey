# 9. Scripted Blender asset pipeline with a file-based registry

Status: accepted (2026-12-26)

## Context

Future 3D models will largely be made by AI agents on a headless server without a GPU. They need to
create, check, see and correct a model through commands. The game itself must stay a TypeScript web
application.

## Decision

- Models are described by Python generators, run by Blender 4.5 LTS in background mode. Python exists only
  in `tools/assets/blender`. The rest of the tooling is TypeScript in the workspace package `tools/assets`,
  run directly by Node.js.
- GLB is the runtime format. Blender's exporter does the only axis conversion.
- The registry is made of JSON files. A generated, static manifest is the contract with the browser, defined
  in `packages/contracts`. There is no database table, endpoint or service.
- Sources, GLB files, previews and records are committed. Generation is an explicit command, never part of
  a build, and CI only validates.
- Validation uses the Khronos glTF Validator and Three.js itself. The validator has no stable 2.0 release:
  `2.0.0-dev.3.10` is the official package, has no dependencies and runs only in the tooling.
- Previews use Cycles on the CPU. What the game shows is checked separately, with the Asset Studio in a
  browser.

Blender as a Python module (`bpy` from PyPI) was not chosen: it would need a matching Python installation,
while the official download includes its own.

## Consequences

- Cloning, building, testing and running the game need neither Blender nor Python.
- The same generator gave identical GLB files on macOS (ARM) and Linux (x86-64), so differences in Git mean
  real changes. Changing the Blender version may change every file at once and deserves its own commit.
- Binaries grow the repository. Git LFS needs a new decision.
- Production builds include the files of diagnostic assets, about half a megabyte that nothing requests.
