# Asset pipeline

Planned workflow. There are no assets, Blender is not required, and no tooling exists yet.

## Source and runtime assets

| Location                 | Contents                                                      |
| ------------------------ | ------------------------------------------------------------- |
| `assets/source/`         | Editable originals: `.blend`, layered textures, raw audio     |
| `apps/web/public/assets` | Exported files the browser downloads: `.glb`, textures, audio |

Everything in `public/assets` is public. Never put source files there, and never edit an exported
file: change the source and export again.

```mermaid
flowchart LR
  source[assets/source<br/>.blend] -->|export from Blender| glb[.glb]
  glb -->|optimize, later| public[apps/web/public/assets]
  public -->|HTTP| browser[React Three Fiber]
```

## Conventions

- Names use lowercase kebab-case and describe the content: `<name>[-<variant>].<ext>`.
- An exported file keeps the name of its source and mirrors its folder.
- Animations are named inside the file, in kebab-case.

## Formats

- **Models:** GLB by default, a single file with textures and animations. glTF with separate files
  only when they must be shared or inspected.
- **Textures:** PNG or WebP. GPU-compressed KTX2 may be evaluated later.
- **Audio:** decide when audio work starts, checking browser support through Howler.js.
- Apply transforms before exporting. glTF uses metres and Y up.

## Licensing

Every third-party asset needs a record before it is committed: file, author, origin URL, licence and
its version, required attribution, and modifications. Do not commit assets with unknown terms or
terms that forbid redistribution. The place and format of the record are decided with the first asset.

## Later

- **Optimization:** mesh compression (Meshopt or Draco), texture compression, instancing, levels of
  detail. Measure before adopting any.
- **Large files:** Git keeps every version of a binary. Consider Git LFS when binaries change often
  or cloning becomes slow, and object storage when runtime assets outgrow the repository. Neither is
  enabled.

There are no polygon budgets or style rules until the [art direction](ART_DIRECTION.md) is defined.
