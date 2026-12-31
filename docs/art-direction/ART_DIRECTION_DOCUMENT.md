# Mortal Odyssey
## Art Direction Document — v1.1

**Status:** Approved art direction; technical budgets and visual quality subject to validation.
**Date:** December 28, 2026; revised December 31, 2026
**Intended path:** `docs/art-direction/ART_DIRECTION_DOCUMENT.md`
**Companions:** `docs/game-design/GAME_DESIGN_DOCUMENT.md` (GDD v1.1), `docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md` (UI/UX v1.0)

### Governance

This document consolidates the eleven approved art-direction blocks. **CONFIRMED** means an approved visual or production principle; **PROVISIONAL** means a starting target to validate; **OPEN** means a decision requiring a prototype or repository inspection; **FUTURE** means not required by the first quality gate. The GDD owns gameplay rules, content eligibility and scope; this document owns artistic identity and asset production standards; the UI/UX Design Document owns interface design, navigation, presentation and interaction. Examples of enemies, buildings, items and variants are not a commitment to ship them in the first campaign. Do not change confirmed game design to accommodate artwork. Do not mistake reference illustrations from the design discussion for actual exported assets or licensed production material. The reference descriptions below are the briefs; no external images are bundled.

### Revision history

| Version | Date | Approved changes |
|---|---|---|
| 1.0 | 2026-12-28 | Initial approved art direction |
| 1.1 | 2026-12-31 | One iconic default appearance per profession in the MVP, decided on 2026-12-30; cosmetic customization classified as FUTURE; modular infrastructure, shared rigs, animations and dynamic equipment preserved (section 02) |

## 01 — Visual Identity & Art Pillars

**CONFIRMED:** Premium Low Poly + Tabletop Miniatures. A handcrafted mythological Ancient Greek board game brought to life, rather than generic primitive low poly or photorealistic AAA art. The world is epic and credible; protagonists occasionally behave absurdly. Humor comes from objects, poses and actions rather than making the entire world a parody.

- **Handcrafted:** selectively beveled edges, designed silhouettes, intentional material transitions and restrained surface variation, with the character of a collectible painted miniature.
- **Mediterranean:** olive vegetation, limestone, marble, terracotta, warm bronze, linen and Aegean blue establish place.
- **Stylized:** simplified geometry, heroic proportions and exaggerated signature equipment; no realistic micro-detail requirement.
- **Readable:** recognizable from an elevated camera, at television distance and during shared-screen controller play. Gameplay indicators take precedence over decoration.
- **Playful:** expressive professional identities, unusual weapons and satisfying animation within a serious mythological setting.

Quality is not the number of polygons. A polished silhouette, visual hierarchy and consistent lighting matter more than dense geometry. Avoid unmodified primitive assemblies, excessive subdivision, noisy textures, indiscriminate bevels, oversaturated toy-like colors and constant magical glow. Use geometry, smooth shading where appropriate, intentional facets and selective detail. Review assets both close up and at actual play distance.

## 02 — Character Design

**CONFIRMED:** Heroic Miniature proportions, approximately 5–6 heads tall; no physical miniature pedestal baked into meshes. Slightly larger heads, hands, tools, helmets and signature accessories improve recognition. Dynamic renderer-owned rings or indicators express selection, active character, owner and relevant state. Indicators must not rely solely on color or be confused with actual collision footprints.

### Professional identity

| Profession | Silhouette and signature design | Starting color accents (provisional sRGB) |
|---|---|---|
| Engineer | Craftsman, exposed arms, leather apron, hammer, bronze tools and small mechanisms | #70513B #AC8653 #BEB29C #565952 |
| Physician | Light linen, medicinal satchel, staff, herbs, bandages and containers | #E5DCC8 #879B72 #9E805D #6C7864 |
| Philosopher | Expressive beard or face, draped robes, scrolls, oversized leather-bound tome | #D7CBB0 #627E94 #78654D #ABA28D |
| Soldier | Corinthian helmet, bronze armor, round shield, spear, red cloak | #AD8750 #98483D #58483A #D7C4A0 |
| Hunter | Light clothing, bow, quiver, leather, fur and natural accessories | #687747 #8E7855 #544A38 #B7AD85 |
| Priest | Ceremonial robes, religious motifs, staff, gold accents | #79658E #E4DBC8 #C0A05B #52445E |
| Merchant | Broad belt, coin bags, textiles, amphorae and ornamented clothing | #B98143 #92705A #C1A05C #754F3D |
| Navigator | Rope, blue tunic, sturdy arms, nautical tools and anchor | #427F98 #B2A58B #68594B #D1C8B5 |

These are visual archetypes, not fixed gender/body requirements or equipment restrictions. A profession remains recognizable even when ordinary weapons change. Duplicate professions in the four-character party must remain distinguishable: in the MVP by name, owner label and color, and selection ring, not by cosmetic variants.

### Customization and equipment

**CONFIRMED (product owner, 2026-12-30), MVP scope:** One iconic default appearance per profession. No additional cosmetic variants of hair, beard, face, body, skin tone or clothing are required or produced. Preserve the existing modular character-generation infrastructure, the shared rigs and animations, and the dynamic equipment attachments.

**FUTURE:** Cosmetic customization. Its approved direction is modular presets, not a sculpting UI: compatible body presets (slender, standard, robust), faces, hair, beard, skin tones and secondary clothing colors, without continuous facial or anatomy sliders initially. Expand variants only after fit and deformation are proven. The exact variant catalog is OPEN.

**CONFIRMED, including the MVP:** Hybrid appearance: dynamically attached primary/secondary weapons and shields, replaceable helmets and compatible armor variants; retain base professional clothing cues and mostly fixed small accessories. Rings and amulets need not be rendered; backpack contents are not shown individually. Equipment slots and eligibility are governed by the GDD, not inferred from visual sockets. Shared skeleton, rest pose, skinning conventions and attachment transforms must be compatible across modules. Do not require a separate GLB for every possible combination. Runtime versus offline composition of skinned garments is OPEN and must be validated before expanding the catalog.

Humorous objects (tomes, busts, amphorae, pepper barrels, oversized anchors) receive the same craftsmanship as conventional weapons. Express personality through silhouette, gesture and anticipation rather than low-quality caricature.

## 03 — World Board & Terrain

**CONFIRMED:** Integrated modular diorama. Individual hex boundaries remain readable, but roads, terrain transitions and decoration form a coherent landscape. Avoid both disconnected floating blocks and a completely invisible grid. Reuse the existing logical hex engine; visual geometry never defines traversal rules.

Four layers: tile base, terrain surface, decorative props (vegetation, stones), gameplay props (bridges, buildings, entrances, discoverable objects). Terrain origin is the center of the top surface; the base extends beneath it. Match the existing pointy-top axial grid, tile radius and X/Z runtime convention after inspection. Adjacent tiles must meet without cracks, overlaps or road discontinuities. Roads and coasts may use edge-aware variants; exact masks and seam implementation are OPEN.

| Biome candidate | Visual identity |
|---|---|
| Plains | Olive and dry grass, dirt paths, open space |
| Forest | Olive trees, cypresses, low brush and limestone rocks |
| Mountains | Angular limestone formations, sparse vegetation |
| Hills | Rolling dry grassy contours and rock outcrops |
| Coast | Sand, stone, turquoise shallows |
| Sea | Aegean blue, restrained waves |
| Ruins | Broken columns, masonry and vegetation |
| Drylands | Warm dry earth, sparse scrub |
| Volcanic | Dark rock and selective lava/fire accents |

Only campaign-required biomes are production scope. Use deterministic decorative seeds for placement, scale, rotation, tint and variation, isolated from authoritative gameplay RNG; cosmetic changes must not alter dice, encounters or movement costs. Reserve clear paths/occupancy zones for tokens and indicators. Avoid objects covering units or disguising traversability. Decorative variations do not change terrain semantics.

### Dual visual scale

**CONFIRMED:** Exploration uses compressed landmark scale; combat uses relatively coherent character/obstacle proportions. The renderer controls explicit context scale, not bespoke corrective transforms for broken exports. Provisional exploration sizes relative to a human: trees 0.5–1.2×, houses 0.8–1.5×, temples 1.2–2×, mountains 2–4×. These are visual targets, not geography, collision or movement distances. Buildings may represent entire locations.

### Fog of war

Unknown: atmospheric stylized fog obscures terrain and undiscovered content. Discovered: recognizable terrain with muted color/reduced illumination, respecting whatever current information is authorized by game state. Visible: normal colors and current authorized content. Use inexpensive meshes, shaders or sprites; fallback to simpler masks on low-quality settings. Fog is not merely decorative: hidden entities must not be revealed by shadows, labels, particles or previews. Runtime presentation follows existing visibility data; do not change discovery rules.

## 04 — Buildings & Greek Architecture

**CONFIRMED:** Coherent Mediterranean architectural language: limestone and marble, terracotta roofs, columns/frontons, dark wood, linen awnings, amphorae, bronze and selective colored ornament. Stylized historical inspiration, not a documentary reconstruction. Avoid monotonous all-white buildings and generic medieval fantasy architecture.

| Building candidate | Recognizable visual cues |
|---|---|
| Forge | Anvil, furnace, tools, warm localized fire |
| Clinic | Linen curtains, medicinal containers, herb garden |
| Academy | Open colonnade, benches, scrolls, olive tree |
| Market | Cloth awnings, crates, stalls, amphorae |
| Harbor | Wooden pier, ship silhouette, coastal storehouse |
| Training ground | Sand courtyard, shields, training dummies |
| Defensive walls | Limestone walls, towers, gates |
| Temple | Columned structure, fronton, deity-specific ornament |

Construction visuals are modular: foundations, scaffolding, completed building and compatible upgrades using ornaments, extensions, tools, flags or lighting. Only represent states/levels supported by actual gameplay; do not invent ten upgrade levels or construction timers. The GDD allows one collective temple at a time. Reuse a common temple structure with deity-specific modules: Zeus (eagle/lightning/gold), Ares (shields/spears/red), Poseidon (trident/water/blue), Hephaestus (hammer/forge/bronze). Other deities may receive matching motifs later. Divine wrath can alter presentation (storm, maritime tempest, threat indicators) but gameplay determines actual effects and durations.

## 05 — Creatures & Enemies

**CONFIRMED:** Threatening, stylized heroic miniatures of variable scale, with distinctive silhouettes and mythology-inspired traits. No universal cute mascot treatment or photorealistic horror. Major creatures should feel special compared with ordinary opponents.

| Creature | Visual brief |
|---|---|
| Minotaur | Heavy torso, powerful arms, prominent horns, bronze details and weighty stance |
| Medusa | Recognizable snake hair, serpentine motifs/body variant, supernatural gaze |
| Cyclops | Huge arms, massive posture, single expressive eye, stone weapon |
| Hydra | Distinct multiple necks/heads, reptilian form, readable from above |
| Cerberus | Three readable heads, heavy canine body, restrained underworld accents |
| Sphinx | Majestic lion form, wings, mysterious expression |
| Other candidates | Centaurs, harpies, chimera; distinct species silhouettes as content requires |

Common enemies: bandits, rival soldiers, pirates, wolves, boars and bronze automatons. Humans may reuse the compatible humanoid rig, garments and weapons; nonhuman anatomy can use specific rigs. Provisional visual scale relative to humans: small 0.3–0.7×; ordinary 0.8–1.2×; large 1.3–1.8×; giant 2–3×; colossal 3×+. Minotaur target 1.5–1.8×, Cyclops 2–3×. Visual size is not a declaration of tile occupancy. Multi-hex creatures are FUTURE/OPEN gameplay, not a first-gate requirement. Check large silhouettes for occlusion at combat camera distance.

## 06 — Weapons, Items & Equipment

**CONFIRMED:** Slightly exaggerated, readable weapon proportions with recognizable bronze, iron, wood, leather, linen and stone. Ordinary equipment does not glow continuously. Examples: xiphos, spear, round shield, bow, hammer and ceremonial staff. Professional humor: oversized reinforced tome, marble philosopher bust, pepper barrel, anchor, oil amphora and improvised trap. Distinctive grip/origin conventions enable modular use; two-handed weapons require compatible poses.

Rarity visual language (provisional accent colors): Common #95958C, Uncommon #78905E, Rare #527FA8, Epic #9171AD, Legendary #C6A052. Progress from practical shapes to refined craftsmanship, distinctive ornament and unique mythological silhouette. Reserve restrained supernatural effects for suitable items. Rarity must also have text/icon cues; UI applies rarity framing, not the PNG itself. Actual rarity and stats belong to game-content.

Resources: wood bundles, limestone stones, metal ingots, herbs, folded textiles and drachma coins. Consumables, quest objects, relics and documents use coherent representations. Generate reusable 3D representations and inventory icons from the same source where applicable, staged according to MVP content needs. Do not generate the full catalog before the reference quality gate.

## 07 — Materials & Color Palette

**CONFIRMED:** Natural Mediterranean palette; simplified glTF-compatible PBR with selective handcrafted detail. Shared material library, not independent ad hoc definitions. Flat colors and geometry are the baseline; vertex colors, small textures or atlases may support hero assets. Avoid unique high-resolution textures for every prop. Palette values are sRGB design swatches; convert appropriately for Blender linear material inputs and validate color management against runtime.

| Preset | sRGB | Metalness | Roughness (provisional) |
|---|---|---:|---:|
| Bronze | #AB8650 | 0.7–0.9 | 0.35–0.55 |
| Iron | #7D8387 | 0.8–1.0 | 0.4–0.65 |
| Gold / Divine Gold | #D1AD58 | metallic if metal | validate |
| Silver | #BEC4C6 | metallic | validate |
| Limestone | #D7C9AC | 0 | validate matte |
| Marble | #E9E3D4 | 0 | 0.5–0.75 |
| Terracotta | #B66546 | 0 | 0.7–0.9 |
| Dark Wood | #604937 | 0 | 0.7–0.9 |
| Leather | #79563D | 0 | 0.65–0.85 |
| Linen | #DFD4BA | 0 | 0.85–1.0 |
| Olive Grass | #788551 | 0 | validate |
| Dry Grass | #B6B47B | 0 | validate |
| Earth | #997451 | 0 | validate |
| Sand | #D5BD90 | 0 | validate |
| Aegean | #427F98 | 0 | validate water treatment |
| Turquoise | #72B2AC | 0 | validate |
| Mythic Purple | #79658E | context dependent | validate |
| Mythic Crystal | context dependent | context dependent | 0.15–0.35 |

Additional reusable presets may include sacred fire and underworld stone. Use named derivations for tint/finish variants. Do not assume procedural Blender shader graphs export to glTF: use supported Principled inputs, bake where necessary, and inspect actual GLBs. Material sharing should reduce draw calls where runtime permits; separate GLB material definitions do not automatically imply shared runtime instances.

## 08 — Lighting & Atmosphere

**CONFIRMED:** Mediterranean diorama lighting: warm directional sunlight, soft environmental fill, readable faces and geometry, contact shadows, moderate directional shadows and subtle ambient occlusion if affordable. Metal must have a suitable environment/reflection contribution. Use consistent color management; avoid crushed shadows, blown highlights and strong depth-of-field during play.

Atmosphere presets: Mediterranean Day (default), Divine Storm, Underworld, Sacred Forge, Divine Sanctuary, Night Camp. Change light, fog, sky/color and restrained effects as needed. No requirement for dynamic day/night or weather simulation. Events and game state determine when presets apply. Keep indicators and interactable areas readable under all moods.

Retain existing orthographic board camera. Provisional elevation 40–55 degrees above horizontal, smooth bounded zoom, player-controlled rotation, wide exploration view, closer combat framing, detailed inspection view and brief optional narrative camera motions. Validate camera conventions with existing sandbox rather than replacing camera controls. No camera tricks that hide important gameplay information.

## 09 — Animations & Visual Effects

**CONFIRMED:** Miniatures come alive with stylized animation, not rigid pieces sliding indefinitely. Shared humanoid animation library where compatible; creature-specific rigs when anatomy requires. No complex facial rig or fully articulated fingers required initially. Use expressive anticipation, readable action and short recovery. Professional examples: solemn tome swing, spice throw, engineer deploying trap, navigator swinging anchor.

| Animation | Priority |
|---|---|
| Idle, Walk, Run | Initial animation library |
| Melee Attack, Ranged Attack | Initial, weapon-specific where required |
| Receive Hit, Downed, Defend | Initial |
| Victory, Interact, Craft, Heal, Cast Divine Ability | Later as content requires |
| Professional techniques | Specific to content |
| Emotes | Future |

The first quality gate is a subset: validate a shared rig with idle, walk and a representative melee clip; do not build every clip yet. Provisional presentation durations: movement per hex 0.2–0.4 s; basic attack 0.5–0.9 s; advanced ability 0.8–1.5 s; dice 0.6–1.2 s; hit reaction 0.2–0.4 s; boss ability 1–2 s; victory beat 2–4 s. Playback speed/reduced-motion preferences should be supported when the presentation layer is developed. Animation never decides gameplay results, modifies RNG, or authorizes movement. In-place locomotion is a recommended implementation default to validate; authoritative board positions drive movement.

VFX: physical impact arcs, orange fire, green/purple poison, psychic rings, golden divine light, soft green healing, weather and status cues. Prefer lightweight geometry, sprites, particles and shaders. Do not obscure affected hexes or enemy telegraphs; combine shape/symbol and color. Avoid intense flashing or forced camera shake; support reduced effects. Actual damage types, status outcomes and timings belong to GDD/game state.

## 10 — Blender Asset Standards

### Production model

**CONFIRMED:** Offline Blender/Python asset generation, shared reusable library, reproducible generators, GLB runtime exports, transparent rendered icons, metadata and automated validation; manual artistic approval in Asset Studio. Blender is never a runtime dependency. Reuse the existing pipeline and registry rather than creating a competing toolchain. The following directory structure is illustrative and must be reconciled with the repository:

```text
art/
  library/{geometry,materials,characters,architecture,vegetation,rigs,animation,rendering,export,validation}/
  generators/{characters,creatures,terrain,buildings,weapons,items}/
  presets/
  references/
  tests/
```

Library responsibilities include primitives with selective bevels, organic shapes, reusable anatomy and clothing, architectural columns/roofs/walls, material presets, rig and socket definitions, animation helpers, studio camera/light presets, export and validation. Build helpers when demonstrated by real reference assets; avoid premature abstractions. Prefer explicit deterministic seeds, pinned/documented Blender version, deterministic geometry generation, no implicit downloads or unlicensed assets. Reproducibility means equivalent geometry, metadata and render appearance within documented tolerances; do not promise byte-identical GLBs across Blender versions/platforms.

### Coordinates, units and origins

| Property | Starting standard |
|---|---|
| Blender units | Metric, 1 unit = 1 m |
| Human reference | 1.8 units tall, excluding helmet ornament, weapon or peana |
| Human proportions | 5–6 heads |
| Blender up/front | +Z up, -Y forward |
| GLB/runtime up/front | +Y up, +Z forward; verify actual exporter and renderer conventions |
| Character origin | Ground contact between feet |
| Weapon origin | Grip center, consistent attachment axes |
| Shield origin | Grip/attachment center |
| Building origin | Center of footprint at ground level |
| Terrain origin | Center of hex top surface |
| Tree/prop origin | Ground contact |

Normalize transforms before export without breaking skinning, animation or bind matrices. Keep coordinate conversion explicit and tested using imported GLBs. Existing renderer conventions take precedence over unverified coordinate assumptions; document discrepancies and agree a single boundary conversion. No per-asset corrective rotation or scale hacks in React. Intended exploration/combat scale multipliers are valid and separate from correction. Validate local bounds, world bounds, socket transforms and forward orientation; do not infer correctness from Blender viewport alone.

### Geometry and performance budgets (provisional)

Measure actual exported, triangulated geometry after evaluated modifiers, including equipped geometry in equipped-character totals. Count primitives/materials and report file size; assess draw calls, shadow casters, texture memory, skinning and frame performance in representative runtime scenes. Instancing and shared resources should be considered for repeated props. Budgets are configurable targets and initial upper limits, not empirically established performance guarantees.

| Category | Target triangles | Initial upper target |
|---|---:|---:|
| Equipped human | 3,000–7,000 | 10,000 |
| Human enemy | 2,000–5,000 | 8,000 |
| Common creature | 1,500–4,000 | 6,000 |
| Mythological boss | 5,000–12,000 | 20,000 |
| Weapon | 150–600 | 1,000 |
| Small object | 50–300 | 600 |
| Tree | 150–500 | 800 |
| Rock/bush | 30–150 | 300 |
| Ordinary building | 800–2,500 | 4,000 |
| Temple | 2,000–5,000 | 8,000 |
| Hex base | 30–150 | 300 |

| Category | Material count target | Texture target if needed |
|---|---:|---|
| Small object | 1–2 | Generally none |
| Weapon | 1–3 | Up to 512 px |
| Human | 3–6 | Up to 1024 px |
| Major creature | 3–6 | Up to 1024 px |
| Building | 2–5 | Shared textures |
| Vegetation | 1–2 | Shared textures |

Selective bevels, authored silhouettes, coherent normals and intentional smooth/flat shading are required. Avoid duplicate/invalid geometry, invisible geometry without a purpose, accidental intersecting parts and excessive subdivision. Intentional layered garments and intersecting stylized forms are permitted where they render correctly; do not require all objects to be watertight solids. Configure warnings and failures separately; report exceptions rather than silently relaxing a budget.

### Rig and modular attachments

Use a versioned shared humanoid rig and canonical rest pose. Skeleton includes root, pelvis, spine, neck, head, upper/lower arms, hands, upper/lower legs and feet; optional clavicles, toes or accessory bones as justified. Exact bone hierarchy, axes, names, bind transforms and rest pose are OPEN until first rig validation. No complex facial skeleton or individual finger bones initially. Define skin weight limits consistent with glTF/runtime; validate weights, bone references and deformation. Export runtime deformation skeleton and baked clips, not unsupported Blender-only constraints. Do not duplicate separate incompatible humanoid rigs across professions.

| Socket | Purpose |
|---|---|
| socket_hand_r | Primary weapon |
| socket_hand_l | Secondary weapon/shield |
| socket_back | Stowed weapon/accessory |
| socket_head | Helmet |
| socket_hip_l | Tools/stowed items |
| socket_hip_r | Bags/accessories |
| socket_fx_head | Status effects |
| socket_fx_center | Combat effects |
| socket_fx_ground | Ground effects |

Document local axes and grip alignment. Sockets must survive export as nodes or an equivalent documented representation, follow the correct animated bone and be verifiable in Three.js. Two-handed attachments require compatible poses, not arbitrary offsets. Test weapon replacement, shield attachment, and garment fit. First gate uses one body; additional body/head variants and modular skinned clothing require compatibility testing before production expansion.

### Asset outputs and identity

Stable English snake_case IDs, independent of translated display names. Examples: `character_soldier`, `head_human_001`, `hair_short_001`, `armor_bronze_hoplite`, `weapon_bronze_xiphos`, `creature_minotaur`, `building_forge`, `building_temple_zeus`, `terrain_forest_001`, `prop_olive_tree_001`, `item_healing_potion`, `resource_wood`, `anim_humanoid_walk`, `vfx_divine_blessing`.

Illustrative per-asset structure (adapt registry conventions):

```text
weapon_bronze_xiphos/
  generate.py
  model.glb
  preview.webp
  icon.png
  metadata.json
  validation.json
```

Source generators and inputs are versioned. Preserve .blend sources where manual work is not reproducible from Python; do not require one .blend per procedural asset. Runtime model is self-contained GLB with compatible materials/textures. Preview is for Asset Studio; icon only where applicable. Generated binaries follow existing repository storage/versioning policy. Metadata and reports must reflect actual outputs rather than estimated counts.

Illustrative metadata (not an imposed schema):

```json
{
  "id": "weapon_bronze_xiphos",
  "version": "1.0.0",
  "category": "weapon",
  "styleVersion": "1.0",
  "files": {"model": "model.glb", "preview": "preview.webp", "icon": "icon.png"},
  "geometry": {"triangles": 420, "materialCount": 3},
  "rig": null,
  "attachment": "socket_hand_r",
  "generatorSeed": 42
}
```

Document actual schema, source/generator version, dimensions, compatible rig version, animations, sockets and validation status where applicable. Metadata is visual/technical, not authoritative combat stats or gameplay rarity. Keep asset IDs mapped through existing game-content/registry mechanisms without changing gameplay rules.

### Standard icon and preview rendering

Inventory PNG: transparent 256×256 initial target, orthographic studio camera, consistent framing/margins, soft lighting, readable silhouette, no UI rarity border, labels or baked background. Use the same model/materials as runtime. Category-specific camera angles are permissible when needed for readability; document them. Render previews with a shared studio preset; character review includes front, side, rear and gameplay-angle views. Preview format WebP where supported by existing tooling. Validate alpha and actual image size; do not confuse a reference image with a render of the generated model.

### Technical QA and artistic QA

Automated mandatory checks: valid GLB structure and importability, unique IDs, existing files/textures, finite valid transforms/geometry, expected orientation/origin/dimensions, glTF-compatible materials, required rig/sockets/clips per category, icon when required. Validate actual exported data; check geometry indices, bounds, skin weights and clip channel targets as applicable. Triangle/material/file-size limits are configurable warnings/errors. Test deterministic regeneration, export/load round trip and meaningful negative fixtures. Record actual validator version and results; do not fake reports.

Manual artistic gate in Asset Studio and integrated runtime: compare to visual pillars and approved references; inspect silhouettes, palette, materials, clipping, deformation, scale, composition, shadows, readability at television distance and animation quality. Technical pass is not artistic approval. Candidate status remains pending until product-owner approval. If Python-generated geometry cannot achieve the brief, show actual results and propose targeted revisions or a manual modeling/hybrid workflow rather than claiming success or bulk-producing weak assets.

## 11 — Golden Reference Assets

The golden collection tests the art system, not campaign scope. Each asset must be reproducible and registered in the existing pipeline, have actual exports and previews, documented technical checks and an artistic review checklist. All eight models/terrain references plus one integrated scene are required before broad parallel production, unless the product owner explicitly changes the gate.

| ID | Reference | Brief and validation |
|---|---|---|
| GR-01 | Soldier | Heroic humanoid, bronze Corinthian helmet/armor, red cloak, round shield and spear identity; verify anatomy, rig, equipment and animation. Use GR-07 to demonstrate attachment/replacement. |
| GR-02 | Philosopher | Expressive face/beard, ivory/blue robe, oversized leather tome; reuse compatible humanoid rig, validate drapery, personality and humor. |
| GR-03 | Plains Tile | Integrated hex base, olive/dry grass, dirt path; verify alignment, surface origin, palette and adjacent tile seams. |
| GR-04 | Forest Tile | Olive trees/cypresses, brush and rocks; test deterministic decoration, clearance, reuse and readability. |
| GR-05 | Greek Temple | Doric-inspired columns/fronton, limestone/marble and terracotta roof, modular divine ornament; verify building scale and reuse. |
| GR-06 | Minotaur | Robust threatening anatomy, horns, bronze accents, approximately 1.5–1.8× human; validate nonhuman anatomy, scale, rig strategy and threat silhouette. |
| GR-07 | Bronze Xiphos | Recognizable Greek sword, warm bronze, leather grip, bevels, grip origin; validate modular attachment and rendered icon. |
| GR-08 | Amphora | Terracotta, handles and restrained painted geometric motifs; validate small object craftsmanship, materials and icon. |
| GR-09 | Integrated Golden Scene | Real R3F renderer, coherent small hex board with plains/forest/paths, temple, soldier, philosopher, Minotaur, weapons/props, dynamic indicators, orthographic camera, diorama lighting, shadows, fog and basic animation. |

The integrated scene is visual QA only, not a campaign, new combat implementation or replacement of the working sandbox. Review exploration and combat framing, visibility and performance on the development machine and target TV/PC where available. Screenshots should include camera distance, viewport and settings. Report measured frame/render statistics where available; no invented FPS targets/results.

### Delivery sequence

1. **Art Foundation:** inspect existing pipeline; establish shared material/geometry helpers, units/axes, initial rig/socket contract, export, icon/preview, metadata and validators. Keep implementation narrowly driven by first references.
2. **First Quality Gate:** GR-01, GR-03, GR-07, GR-08. Generate actual models, demonstrate shared humanoid idle/walk/melee subset and sword attachment, adjacent plains tiles, consistent previews/icons. Stop for visual review; iterate until approved.
3. **Golden Reference Collection:** GR-02, GR-04, GR-05, GR-06. Expand shared helpers and compatible rig/terrain/building components based on validated foundation.
4. **Integrated Golden Scene:** GR-09. Verify all references together in real renderer, both scale contexts, camera, materials, lighting, fog, animation and performance. Obtain manual approval.
5. **Parallel production:** only after approval; agents for humanoids and their equipment (not cosmetic customization, which is FUTURE), terrain/vegetation, architecture, weapons/items, creatures, animation/VFX. Shared contracts and versioned references; changes to the standard require coordination and approval.

### Open decisions and guardrails

- Exact repository paths, Blender version, export invocation, Asset Studio registry and renderer conventions require inspection.
- Geometry/material/texture budgets, scale multipliers, lighting values, animation timings and palette rendering require visual and performance validation.
- Exact skeleton/rest pose, socket axes, garment compatibility, runtime vs offline composition, terrain edge masks and fog implementation require prototypes.
- The GDD, not the ADD, decides which assets are needed for the MVP and first campaign. No mass generation, final UI, new gameplay systems, database changes, online networking or content expansion in the first gate.
- The approved references are not yet created or visually verified. Treat scripts and generated models as candidates until manual approval.
