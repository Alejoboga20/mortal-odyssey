# GR-02: Philosopher

The second character of the golden reference collection, and its weapon. It shows that the parts of
[ART_FOUNDATION.md](ART_FOUNDATION.md) make a different profession: same skeleton, sockets, clips, materials
and finish as the soldier, with another silhouette.

**Status:** the product owner approved `character-philosopher`, `character-philosopher-young` and
`weapon-philosophical-tome` on 2026-12-28.

## Assets

| Asset                         | Triangles | Materials | Notes                                                   |
| ----------------------------- | --------- | --------- | ------------------------------------------------------- |
| `character-philosopher`       | 8109      | 5         | Bald, long grey beard, linen chiton, blue himation      |
| `character-philosopher-young` | 7229      | 5         | Same generator: fabrics exchanged, brown hair and beard |
| `weapon-philosophical-tome`   | 990       | 3         | `socket_hand_r`, with an inventory icon                 |

The philosopher with the tome has 9,099 triangles: above the target of 7,000, below the limit of 10,000. The
tome is above the target of 600 and just below the limit of 1,000. Folds and locks of hair are geometry, because
there are no textures.

```bash
pnpm assets:generate weapon-philosophical-tome character-philosopher character-philosopher-young
pnpm assets:preview character-philosopher character-philosopher-young --views all
pnpm --filter @mortal-odyssey/e2e test:e2e:assets philosopher-review.spec   # pictures from the real renderer
```

## Parts

| Part                            | Where                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| Skeleton, sockets, four clips   | Shared, unchanged                                                                                |
| Fists, legs, sandals, skull     | Functions of `generators/characters/soldier.py`                                                  |
| Short beard and cap of hair     | The same. The young philosopher wears them                                                       |
| Face, long beard, hair          | `generators/characters/philosopher.py`, with `lock` from `pipeline/hair.py`                      |
| Chiton, himation, belt, scrolls | `generators/characters/philosopher.py`, with `loop` `tint` and `tuck` from `pipeline/drapery.py` |
| `melee-tome`, `idle-ponder`     | `pipeline/humanoid_scholar_clips.py`                                                             |

- `loop` lays a sash or a belt around whatever is below it, found with rays. `tint` darkens the valleys of folds.
  `tuck` makes room below a layer: see [Clothing in motion](#clothing-in-motion).
- `build(robe, cloak, hair, style)` makes the variants. The fabrics are names of presets that have folds in
  `FOLDS`.
- `philosopher-blue` is a new preset with the document's `#627E94`. Hair is linen that is painted darker.
- The meshes are `body`, `chiton`, `himation` and `belt`. The body under the clothing is not modelled.

**A change to the parts of `soldier.py` listed above also changes the philosopher.** The record of the
philosopher only follows its own generator, so generate both and run `pnpm test:blender`.

## Tome

The spine runs on below the book as a wrapped handle, so it is held like a sword. The covers face the way of the
blow, and the book reaches outwards from the back of the hand, away from the head.

## Clips

| Clip          | Seconds | Contents                                                                       |
| ------------- | ------- | ------------------------------------------------------------------------------ |
| `melee-tome`  | 0.9     | Heaved behind the shoulder, falls, lands with the flat cover at 56 %, recovers |
| `idle-ponder` | 4.8     | Left hand at the beard, with a nod. Loops. Its pose differs from the guard     |

Both work with any humanoid. The timing is presentation, never a rule. `idle-ponder` was not requested: it is an
addition for the posture of the profession. Nothing depends on it. To remove it, take it out of `CLIPS` in
`humanoid_scholar_clips.py`, of both definitions, and of the review page and tests, and generate again.
`tools/assets/tests/philosopher.test.ts` checks the ground, the guard, and the way of the book in every clip.

## Clothing in motion

The layers are chest, chiton, himation and belt. `tuck` removes the faces of a layer that lie well below the next
one and sinks the covered points beside them by 8 to 12 mm, so the lower layer cannot come through in a pose. At
rest nothing visible changes.

Measured on the exported files in 45 poses of the six clips, with rays from 14 directions: the area where a lower
layer is seen just in front of an upper one, more than 10 mm from the upper one's edges, summed over all
directions. The first figure is before `tuck`.

| Clip           | Mean, cm² | Worst pose, cm² |
| -------------- | --------- | --------------- |
| Rest pose      | 74 → 59   | 74 → 59         |
| `idle`         | 71 → 57   | 74 → 59         |
| `idle-ponder`  | 105 → 77  | 108 → 78        |
| `walk`         | 91 → 58   | 169 → 60        |
| `melee-attack` | 213 → 118 | 380 → 167       |
| `melee-thrust` | 120 → 63  | 228 → 80        |
| `melee-tome`   | 334 → 180 | 571 → 274       |

About 59 cm² is not clipping: the neck above the himation and the edges around the belt count too. In `walk` the
measure is therefore clean. What remains in the blows is where sleeves and himation fold over each other at the
armpits.

## Review page

`/philosopher-review` in development, or "Philosopher review" on the start page: both appearances, tome, xiphos
or empty hand, every clip and moment, beside the soldier or alone, in seven framings. The panel
shows what hangs on the hand, how far it was from its socket at most, and the frame rate, draw calls and triangles.
Files:
`apps/web/src/diagnostics/philosopher-review/`.

The `pair` framing, with both equipped characters on seven tiles, takes 123 draw calls and 46,342 triangles by the
renderer's own counters. The frame rate has to be read on a real graphics card: the tests draw in software.

![The philosopher beside the soldier](../images/philosopher-review-pair.png)

## Known limitations

- Cloth follows bones and is not simulated. In wide strides the hem between the legs is flattened, and in the
  blow the end of the himation is stiff. In the blows sleeves and himation cut into each other at
  the armpits.
- Beside the neckline, the chiton swells over the chest next to the sleeve. It is cloth, not clipping, and belongs to
  the approved look.
- Shared clips keep the left fist closed, also when it holds nothing.
- `melee-thrust` plays, but is made for a spear.
- The scrolls belong to the clothing and stand close to `socket_hip_l`: an item there would touch them.
- The hair is not made for helmets. `helmet-corinthian` has not been fitted.
