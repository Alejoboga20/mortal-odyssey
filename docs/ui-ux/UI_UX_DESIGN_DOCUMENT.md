# Mortal Odyssey — UI/UX Design Document

**Version:** 1.0 | **Status:** Product design approved | **Scope:** MVP and explicit future extensions

**Recommended repository location:** `docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md`

## Purpose and authority

Mortal Odyssey is a cooperative, turn-based, mythological Ancient Greek tabletop RPG, played primarily on a shared television with one to four human players controlling exactly four heroes. This document defines its user experience and presentation, not a second gameplay engine.

Read alongside the Game Design Document (GDD), Art Direction Document (ADD), Golden Reference Scene and Gameplay Wave 2 contracts. The GDD governs mechanics; the ADD governs world assets; this document governs interface behavior. The latest approved scope and collective-approval decisions below supersede conflicting older design proposals. Reconcile the corresponding repository documents explicitly; do not silently change mechanics.

Classification: **CONFIRMED** denotes approved direction; **PROVISIONAL** denotes an implementation starting point subject to playtesting or engine verification; **OPEN** denotes an unresolved rule; **FUTURE** denotes deferred scope; **NON-GOAL** denotes an excluded MVP feature. All example names, costs, HP, probabilities, dice formulas, recipes and narrative content used in prior mockups were illustrative, not balance requirements.

## 01 — Visual identity

**CONFIRMED:** Modern Mythological Tabletop, using Dark Premium as its foundation. Warm, natural, handcrafted low-poly 3D dioramas contrast with dark, clean, modern operational UI. Narrative encounters and quest details use ivory/parchment surfaces, with selective Greek ornamentation, bronze and restrained gold accents. Avoid excessive decoration, medieval fantasy styling and enterprise-dashboard appearance.

- The board is the visual protagonist; favor contextual panels over persistent clutter.
- Use actual approved Blender/GLB assets, rendered item icons and consistent character portraits. Concept illustrations are not production assets.
- Use gold for focus and emphasis, semantic colors for gameplay and distinct ownership markers for human players. Never rely on color alone.
- Use the approved Golden Reference Scene as the world-rendering benchmark, including scale, lighting, visibility and occlusion behavior.
- Typography: Cinzel for display and narrative titles; Inter for body, controls and numbers. Maintain readable fallbacks and verify font licensing/distribution.

## 02 — Controller navigation and focus

**CONFIRMED:** Console-first, not a mouse-first website with controller support added later. Shared screen, fullscreen, one to four local controllers; keyboard/mouse alternative. Reference viewport 1920×1080; test on the intended television at actual seating distance.

The active character's human owner controls gameplay and shared gameplay menus. Non-active players may inspect information only when this does not disrupt the shared screen or active action. Collective confirmations, joining, profession selection and pause are explicit exceptions. The host handles lobby administration and disconnect recovery, not unrestricted control of other players' actions. If the same human owns consecutive heroes, announce the hero change without requiring device handoff.

### Navigation principles

Every screen has an initial focus; focus is distinct from selected/confirmed state. Support directional navigation, scroll-into-view, focus restoration, modal capture, cancel/back, and visible control hints. Disabled actions cannot execute and should expose reasons through accessible inspection. Avoid hover-only interactions. Route input through the existing Controller Input System and a shared focus infrastructure. Prevent repeated button presses, held-button carryover between screens, duplicate commands and unauthorized confirmations. Preserve device identity separately from player and character identity.

### Provisional Xbox-style mapping

| Input | Exploration | Menus / combat context |
|---|---|---|
| A | Confirm destination | Confirm focused action/target |
| B | Cancel | Back/cancel |
| X | Contextual interactions | Contextual actions |
| Y | Inventory | Inventory/item access where permitted |
| Left stick / D-pad | Select hexes | Directional focus |
| Right stick | Pan camera | Camera or model rotation |
| LT / RT | Zoom | Contextual camera controls |
| R3 | Recenter active hero | Recenter where applicable |
| LB | Inspect party | Previous tab where applicable |
| RB | End turn | Next tab in menus; end turn in gameplay |
| View | Map overview | Contextual overview |
| Menu | Pause | Pause/settings |

Mappings are contextual, not simultaneous bindings. Confirm with the actual existing input implementation and playtesting. End turn with remaining usable budgets requires confirmation; do not trigger end-turn from a menu tab change. Other controllers should display matching glyphs when available.

## 03 — Main menu and campaign selection

**CONFIRMED:** Main menu features a slowly animated 3D diorama built from approved assets, with restrained dark overlay and title. Reduced-motion mode can disable ambient movement. Options: Continue Adventure (latest valid save), New Adventure, Load Adventure, Settings, Credits. New Adventure is primary if no save exists. No Exit button required for browser MVP.

Campaign selection uses independent adventure cards with cover, title, description, player count (1–4), party size (4), and estimated duration when validated. Show only available campaigns or clearly labeled unavailable future entries; avoid implying unbuilt content exists. Standard difficulty only; no difficulty-selection screen.

New game flow: Main Menu → Campaign Selection → Local Lobby → Party Creation → Party Summary → Brief Narrative Introduction → Exploration. Loading a save restores its party and allows reassignment of human controllers without recreating heroes. Save availability, restoration and persistence are future implementation work, not implied by the menu design.

## 04 — Local multiplayer lobby

**CONFIRMED:** Exactly four hero slots regardless of human count. Device, human player, hero and profession are separate concepts. First joining player acts as host. Each connected human owns at least one hero; each hero has exactly one owner. Suggested initial distribution: 4; 2+2; 2+1+1; 1+1+1+1. Flexible distributions such as 3+1 are allowed.

Display connected players, player labels/colors, ready state and assignments. Each human confirms readiness using their own device. Changes to assignments invalidate relevant readiness. Continue only after valid assignments and all required confirmations. A single human confirms once for all four owned heroes.

Controller disconnection preserves character state. If the active owner's device is disconnected, pause their interaction until reconnect or authorized reassignment. Host may temporarily reassign heroes; human count may change between sessions of the same campaign. No character deletion or profession changes as a side effect. Exact disconnect and reassignment rules must respect session authorization and safe command boundaries; do not interrupt an in-flight atomic transition.

## 05 — Character creation

**CONFIRMED:** Hybrid creation: humans can select professions concurrently using distinct indicators; subsequent hero configuration is sequential on the shared screen. A human owning multiple heroes configures each. Duplicate professions allowed. Display base 3D model, profession strengths, relevant attributes, starting equipment and techniques from content. Right stick rotates inspection model.

Flow per hero:
1. Profession: Engineer, Physician, Philosopher, Soldier, Hunter, Priest, Merchant, Navigator (use actual content identifiers).
2. Attributes: allocate available points on top of profession presets; preview derived statistics and explain modifiers. Use actual rules and validation, not mockup numbers.
3. Patron deity: choose an available implemented patron or none; explain domains, favor benefits, interventions and known change consequences.
4. Identity and summary: name, inspect configuration, confirm. Provide controller-friendly default names and an accessible naming method.

Quick creation uses valid recommended presets and default names, with no unnecessary manual steps. Party summary shows four models, ownership, profession and patron, followed by brief narrative introduction. No mandatory lengthy cinematic.

### MVP scope correction — cosmetic customization

**CONFIRMED:** One iconic default appearance per profession. **NON-GOAL (MVP):** cosmetic editor, hair, beard, face, body, skin tone and clothing color selection; no additional cosmetic variant production. **FUTURE:** cosmetic personalization if desired. Preserve existing modular art infrastructure; do not remove working code solely to reduce scope. **CONFIRMED:** dynamic visible equipment, interchangeable weapons, shields, helmets and other supported gear remain part of progression. Distinguish duplicate professions with names, owner labels/colors and selection rings rather than new cosmetic variants.

## 06 — Exploration HUD

**CONFIRMED:** Contextual, board-first HUD. Persistent information: world round and known region (top left); current main objective and optional tracked side objective (top right); active hero, owner, health, movement points (MP), action points (AP) (lower left); compact four-hero party strip (bottom); contextual controls (lower right). Avoid permanent detailed stats, inventories or favor panels. Adapt placement to avoid occluding important board regions.

Turn presentation: announce active human and hero; present authoritative movement roll; allow movement and interactions in any order permitted by the turn engine; end turn hands control to the next eligible hero. Brief transition and sound, around one second as provisional timing. No rigid movement-before-action phases imposed by UI.

Movement: choose destination, preview authoritative path and cost, display remaining MP after movement, confirm to execute. Reachable hexes use restrained blue outlines; path uses visible line/markers; focused destination uses high-contrast outline; blocked destinations show contextual reasons. Avoid flooding terrain with saturated colors. Active hero uses gold selection and independent ownership identification. Show only information permitted by Fog of War. Animation follows committed movement and cannot apply gameplay twice.

Contextual interaction menu for selected resources, companions, buildings and points of interest: available operations, costs, capacity, reasons for unavailability. Use the same interaction component where possible. No invented actions or costs.

Map overview under demand, no persistent minimap in MVP. Reuse existing camera, zoom, recenter and overview. Fog of War and occlusion presentation follow Golden Scene, not new visibility rules.

## 07 — Inventory and equipment

**CONFIRMED:** Individual visual slot grid with tabs Inventory, Equipment, Resources. Item icons generated by art pipeline, quantities and slot capacity visible. Resources tab is a projection of the same inventory, displaying material-specific carried quantity and limits; never a second inventory. Currency displayed separately according to inventory rules.

Equipment view shows live hero model and actual equipped slots; rotate for inspection. Item detail shows category, quality/rarity when applicable, effects, requirements and available operations. Compare selected and equipped gear with actual stat differences, costs and restrictions before confirmation. No duplicated modifier math in UI.

Actions may include equip/unequip, use, inspect, transfer, deposit or discard as authorized by the engine. Require clear confirmation for destructive actions and protect quest-critical items according to gameplay rules. Show capacity restrictions and rejected quantities; do not discard rewards automatically.

Shared settlement storage: two-column personal/shared view, quantity selector, deposit, withdraw, and **Deposit all materials** shortcut using the existing bulk operation. Respect settlement access and individual carrying limits. Building/crafting may consume storage directly under authorized rules, without manually withdrawing every material.

Character-to-character transfer requires the spatial and ownership rules of the engine (same hex in confirmed exploration design). Show recipient, quantity and capacity. Consent confirmation if required; exact gift/transfer authorization remains OPEN. No advanced inventory sorting system required for MVP.

## 08 — Encounters and dice rolls

**CONFIRMED:** Narrative cards over a dimmed, still recognizable board. Use parchment, restrained ornamentation, title, illustration where available, narrative, and choices. Balanced information: show relevant attribute/skill, cost, difficulty, success probability and general known risks; hide undiscovered narrative outcomes and exact unknown rewards. Disabled choices show why. Do not disclose hidden information through previews.

Choice → check preparation → confirm → authoritative resolution → dice presentation → outcome/consequences → return to gameplay. Use existing probability APIs without consuming RNG. Clearly label what a probability means (e.g. success or better); do not conflate partial success with success. Show natural roll, modifiers, total and difficulty where relevant. Supported outcomes depend on content/engine: critical success, success, partial success, failure, critical failure.

Dice animations are adaptive: compact and fast for movement and routine combat; prominent D20 for important checks; damage dice reflect actual weapon; internal randomness does not require animation. Authoritative result is committed once; presentation never rerolls it. Reduced motion/skip/fast options do not affect outcomes or logical time.

Results show narrative consequences and accepted rewards, including overflow and where it remains available. Do not silently lose items. Show eligible alternative heroes for a check, their known probabilities and ineligibility reasons; requests for assistance respect actual participation, range, consent and costs. Those policies remain OPEN where not specified by GDD. No arbitrary remote hero selection.

## 09 — Combat HUD

**CONFIRMED:** Independent tactical arena with board-first presentation. Top: combat round and initiative order; upper right: selected target details; lower left: active hero, owner, health, MP/AP and relevant conditions; bottom: horizontal contextual action bar. Use Golden Scene combat-scale models and existing camera/selection standards.

Action bar displays available movement, weapon attacks, profession techniques, defensive actions, items, end turn and other actual engine-authorized commands. Actions are not permanently bound to a specific profession-independent button. Display costs, cooldowns, limited uses and reasons for unavailability. Enter targeting mode after selecting action; cancel returns to previous focus.

Detailed attack preview: target, hit probability, damage dice, cost, range, applicable effects, known defenses and restrictions. Data comes from real engine/read-only projections, not UI formulas. Preview area of effect on hexes, affected allies and enemies; friendly-fire warning plus explicit confirmation when a permitted action can harm allies. No blanket prohibition on friendly fire.

Combat feedback: compact dice animation, action animation, floating damage/healing/miss/critical/condition indicators, and optional detailed combat log. Avoid modal interruption for every attack. Use text/icons alongside color; do not obscure the arena. Enemy turns execute automatically with relevant camera tracking, no player confirmation for each enemy action, and no unauthorized gameplay commands during enemy actions. Adaptive animation speed never changes logical time.

Combat summary: outcome (not just victory), rounds, defeated enemies, party conditions, delivered rewards and overflow, relevant narrative consequences. Return to the appropriate exploration or terminal campaign state. Do not award XP or encounter loot a second time. Actual rewards are owned by encounter/coordinator contracts.

## 10 — Settlement management

**CONFIRMED:** Adventure preparation hub, not city builder. Visible development through fixed building sites and modular models. No free placement, worker management, passive production or automated resource chains.

Two entry methods: interact directly with eligible buildings on board or access centralized settlement menu. Both reuse the same panels and commands; neither bypasses location/access rules. Menu shows shared material quantities and available Construction, Crafting, Recovery, Storage, Temple and Trade functions when implemented and authorized.

Construction: select predefined site and eligible building, inspect functionality, material costs and available amounts, prerequisites, builder, difficulty/probability where applicable, time/action cost, progress and upgrades. Show failure/partial results and recoverable paths from engine. Use shared check presentation. No new construction rules in UI.

Crafting: recipe categories, focused recipe and preview item, requirements, material source, quality outcomes and check probability where relevant. Show known locked recipes with reasons; undiscovered secret recipes stay hidden. Use existing cost, check and reward delivery operations. No separate resource ledger.

Recovery: party health and conditions, eligible rest/treatment/clinic actions, location, costs and expected benefits. Do not promise full recovery unless the engine guarantees it. Injuries, fatigue and incapacitation are represented from actual effects projections.

Temple: active collective deity, blessing, relevant wrath, offerings, individual patronage inspection and demolition. Show consequences before abandoning a god. A new temple does not automatically remove previous wrath. Individual patronage stays independent. Only one collective temple according to building rules.

### Collective decision authorization — confirmed product decision

| Operation | Authority |
|---|---|
| Personal crafting / deposit | Character owner |
| Ordinary crafting with shared resources | Authorized active player |
| New building construction | Majority of human players |
| Collective temple demolition | Unanimity of human players |
| Individual patron change | Character owner |

Votes are by distinct human, not by hero. One human controls all four heroes in solo play and confirms once. Majority means strictly more than half (1/1, 2/2, 2/3, 3/4); unanimity requires every participating human. This is an explicit interpretation of approved majority, to be confirmed against implementation. Display proposer, action, costs, known risks, per-player vote state and cancel option. Authorization is tied to the specific proposal and current relevant state, not a reusable blanket approval. Revalidate legality and resources before commitment; stale proposals must not execute. Disconnect, abstention, timeout and votes for upgrades/non-temple demolition remain OPEN; do not silently add timeout or host override policies. The coordinator/domain authorization must enforce the rule; UI-only votes are insufficient.

## 11 — Quests and character progression

**CONFIRMED:** Adventure journal with main, side and completed quests; also represent failed/expired quests where relevant. Show known narrative description, objectives, progress and conditions. Keep HUD focused on main objective plus one optional tracked side quest. Show countdown only for a real mission-specific logical deadline. No global campaign timer. Map markers must not disclose undiscovered locations.

Character sheet: attributes and modifiers, skills, health and derived stats, conditions and remaining logical durations, individual patron, favor thresholds and available divine interventions. Link to inventory/equipment rather than duplicating their state. Read from actual engine projections.

Party level-up is tied to main-story milestones, not traditional combat XP. Announce collective advancement and provide sequential hero progression where allocation is required. Reuse attribute allocation/focus components. Skip unnecessary screens for automatic improvements. Side quests provide content-defined resources/equipment/opportunities, not ordinary leveling.

Campaign end: concise outcome summary, meaningful statistics (world rounds, encounters, battles, critical rolls, completed buildings, final level where tracked), and optional humorous distinctions based on real recorded events. Examples: Enemy of Probability, Architect of Civilization, The Unkillable, Divine Favorite, Walking Warehouse. Avoid invented statistics, compulsory awards for everyone or punitive shaming. Show unlocked content only if actually implemented. No global achievement/ranking/profile system required in MVP. Handle defeat as well as victory.

## 12 — Design tokens and technical standards

### Color tokens — approved starting palette

| Semantic token | Hex |
|---|---|
| surface.canvas | #151719 |
| surface.panel | #222527 |
| surface.elevated | #303437 |
| border.default | #454642 |
| text.primary / ivory | #E9E3D4 |
| text.muted | #A6A49B |
| brand.bronze | #AB8650 |
| brand.gold / focus | #D1AD58 |
| gameplay.health | #B65349 |
| gameplay.movement | #648DAD |
| gameplay.action | #D1AD58 |
| semantic.success | #829761 |
| gameplay.divine | #E2C477 |
| gameplay.curse | #9676AC |
| semantic.danger | #D06D52 |
| semantic.disabled | #66696A |
| narrative.paper | #E9E3D4 |
| narrative.inset | #DCD2BE |
| narrative.ink | #393328 |
| narrative.ornament | #BAA581 |

Player colors: P1 blue, P2 muted red, P3 olive, P4 purple (starting values may reuse semantic palette, but ownership uses separate tokens and labels). Focus: visible gold outline plus surface change; selection: distinct confirmed marker; disabled: muted and reason; danger/success: explicit text/icon. Validate contrast and adjust semantic variants when necessary, particularly text on parchment and dark panels. Do not rely on color alone or force identical colors into incompatible contrast roles.

### Typography and scale

Cinzel (display), Inter (UI/numbers). Provisional 1080p CSS-equivalent reference: main title 48–64 px; screen title 32–40; panel title 24–28; body 20–22; controls 20–24; secondary 16–18; HUD 16–20. Validate actual rendered size and TV distance; support UI scale and text enlargement without cropping. Use tabular numbers where practical. Use restrained spacing, borders and consistent panel hierarchy. Avoid long all-caps body text.

### Reusable components

Use shared implementations (names indicative): GameShell, Screen, Panel, Modal; Focusable, Tabs, ActionBar, ControllerHint; CharacterCard, PartyStrip, AttributeDisplay; HealthBar, MovementPoints, ActionPoints; ItemSlot, ItemGrid, ItemDetails, ItemComparison; DiceRoll, RollBreakdown, OutcomeDisplay; EncounterCard, ChoiceCard, QuestEntry; BuildingCard, RecipeCard, ResourceCost; DeityCard, FavorMeter, WrathWarning; PlayerIndicator, ReadyState, CollectiveApproval; Notification, Confirmation, ErrorMessage.

Build on existing React, TypeScript, Tailwind/shadcn, R3F and controller architecture where present. Centralize semantic tokens and focus behavior. Do not create competing renderer or state engines. Domain state and validation remain in game-core/coordinator; frontend projects state and issues commands. Local presentation state may include focus, panels, animations and previews, not authoritative health, RNG, budgets or inventory.

### Audio and accessibility

Use brief consistent feedback for navigation, confirmation, cancellation, invalid action, dice, turn change, critical result, level-up, wrath and victory. No original soundtrack or complex audio engine required for MVP. Use properly licensed audio. Important feedback must also be visual/textual. Settings: fullscreen, supported display/resolution controls (browser limitations respected), UI scale, graphics quality/shadows/effects, master/music/SFX volumes, device assignment/sensitivity, text size, reduced motion, visual indicators, animation speed and camera preferences. No difficulty selector.

### Technical acceptance and quality gates

- All production screens navigable with controller alone; keyboard/mouse equivalents work. Test 1–4 local humans, flexible ownership, duplicate professions and device reconnect/reassignment.
- Focus initialization, restoration, modal isolation, repeat prevention, scrolling and contextual hints verified.
- Unauthorized or stale commands cannot mutate authoritative state; read-only previews consume no RNG; animations cannot duplicate resolution.
- Collective approvals enforce distinct-human authorization and command-level revalidation.
- No hidden-information leaks through HUD, target previews, quest markers, tooltips or Fog of War interactions.
- All statistics, costs, availability, probability and reward views use actual engine results. No production mock data masquerading as real behavior.
- Test full game flow, invalid actions, overflow, disabled controls, combat transition, recovery, save/load when available, and terminal outcomes.
- Validate 1080p television readability, scalable layout, reduced motion, color-independent status cues and actual browser performance. Report device/browser tested rather than assuming target hardware performance.
- Keep diagnostic review routes separate from production experience; preserve their functionality where useful.

## Cross-document reconciliation and open decisions

Update GDD/ADD scope to defer cosmetic customization and preserve dynamic equipment. Record approved collective voting rules in GDD and coordinator authorization design. Inspect actual repository before modifying these documents; this file does not assert that those edits are already applied.

Open gameplay policies include assistance range/consent, gift consent, precise item action costs, voting exceptions/upgrade and demolition policies, combat-to-world time conversion, and any provisional balance values retained by current engines. Resolve through design or explicit configuration; do not introduce silent UI defaults. Current MVP campaign, content inventory, production asset scope and save architecture are separate upcoming milestones.

## Implementation sequence recommendation

1. Campaign Coordinator and Gameplay Integration II: connect existing systems atomically and validate a diagnostic playable loop.
2. UI Foundation: tokens, typography, shell, controller focus, modal/notification primitives and shared view-model boundaries.
3. Production screen work: menu/lobby/creation, exploration, inventory, encounters, combat, settlement and journal; parallelize only after shared interfaces stabilize.
4. Campaign and save integration, content-specific assets, complete first adventure, television/controller playtesting and balancing.

This is a design specification, not evidence of implemented features. All references to existing code must be verified against the actual repository and merged reports.
