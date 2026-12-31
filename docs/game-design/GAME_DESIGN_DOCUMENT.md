# Mortal Odyssey
## Game Design Document — v1.1

**Status:** Approved conceptual design; numerical balance and content specifications pending playtesting.  
**Date:** December 27, 2026; revised December 31, 2026  
**Intended repository path:** `docs/game-design/GAME_DESIGN_DOCUMENT.md`  
**Audience:** Product, game design, art, engineering, QA, and implementation agents.

## Reading and governance

This document consolidates the design discussions and the latest decisions for Mortal Odyssey. It is the product-level source of truth, not a technical implementation specification or a final content database.

- **CONFIRMED:** Approved design direction or rule. Implementations must respect it.
- **PROVISIONAL:** Illustrative numbers, formulas, content examples, or policies requiring validation; keep configurable.
- **FUTURE:** Deferred functionality; do not implement as part of the initial release unless explicitly authorized.
- **OPEN:** A detail not settled by the design discussion. Do not silently turn it into a permanent rule.
- **NON-GOAL:** Explicitly excluded from the initial design.

Later decisions supersede earlier ones: the party is always four characters rather than three or four; the standard combat arena is compact; specializations are deferred as unlockable professions rather than in-campaign class trees; the initial release has only one difficulty. Examples do not imply that a specific campaign, item, asset, or numerical value is approved for production.

The Art Direction Document (`docs/art-direction/ART_DIRECTION_DOCUMENT.md`) governs artistic identity and asset production. The UI/UX Design Document (`docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md`) governs interface, navigation, presentation and interaction. Neither changes the rules in this document.

### Revision history

| Version | Date | Approved changes |
|---|---|---|
| 1.0 | 2026-12-27 | Initial approved design |
| 1.1 | 2026-12-31 | Cosmetic character customization deferred beyond the MVP (section 05). Collective decisions: strict majority for new settlement buildings, unanimity for demolishing the collective temple, no vote for ordinary crafting with shared resources (sections 04, 10, 11 and 13). Patronage decisions belong to the character's human player (section 13) |

### Contents

1. Game identity
2. Core gameplay loop
3. World and base
4. Party and multiplayer
5. Professions and characters
6. Turn and time system
7. Attributes, skills and dice
8. Encounters and outcomes
9. Professional combat identity
10. Resources, economy and inventory
11. Crafting and construction
12. Combat system
13. Mythology and divine system
14. Campaigns and progression
15. Victory, defeat, difficulty and saves
16. Initial scope and implementation guardrails
17. Open decisions and validation checklist

---

## 01 — Game identity

**CONFIRMED.** Mortal Odyssey (working title) is a cooperative, turn-based tactical RPG set in a mythological interpretation of Ancient Greece. Four ordinary mortals with distinct professions explore a hexagonal world, solve problems through skills and dice, undertake narrative expeditions, and develop a shared base to confront extraordinary threats. Inspirations include For The King and tabletop Dungeons & Dragons; the game must develop its own identity rather than replicate either.

| Dimension | Direction |
|---|---|
| Genre | Turn-based cooperative tactical RPG |
| Presentation | Stylized premium low-poly 3D, isometric-style view |
| World | Explorable hexagonal board |
| Party | Exactly four characters |
| Human participants | One to four; single player controls all four |
| Local play | Shared screen, keyboard/mouse or gamepads; up to four gamepads |
| Online play | Future capability |
| Campaign | Narrative main objectives and optional preparatory adventures |
| Tone | Epic mythological world with absurd and humorous situations, weapons and abilities |
| Economy | Limited resources and functional construction, not a farming simulator |

### Design pillars

1. **Exploration and discovery:** moving into the unknown reveals meaningful opportunities, risks and stories.
2. **Professional interdependence:** occupations shape efficiency and tactics, not arbitrary gates on fundamental actions.
3. **Decisions under uncertainty:** dice matter, but preparation, skill and equipment influence outcomes.
4. **Functional world transformation:** construction opens routes, services and narrative possibilities.
5. **Mortals facing the divine:** mythology affects rules, narrative and encounters, not just decoration.
6. **Every character participates:** every profession can fight and contribute to cooperative decisions.

**NON-GOALS:** city-building as the primary activity, repetitive resource grinding, a survival-needs simulator, mandatory class compositions, or a full parody of Greek mythology.

## 02 — Core gameplay loop

**CONFIRMED.** Combine narrative expeditions with a persistent campaign-specific preparation hub. The order in which quests are discovered depends on exploration; the narrative still has prerequisites and meaningful milestones.

```text
Prepare at base → Explore individual routes → Discover encounters and quests
       ↑                                      ↓
Rest, deposit, craft, build ← Rewards ← Complete optional adventures
       ↓                                      ↓
Meet main quest requirements → Main expedition / defense / narrative milestone
       └────────────────── Return, advance and unlock new opportunities ─────┘
```

| Property | Main quests | Side quests |
|---|---|---|
| Narrative progression | Primary driver | Optional stories and preparation |
| Character levels | Milestone progression | No direct level grinding |
| Resources, equipment, currency | Possible | Primary preparation rewards |
| Requirements | May require buildings, items, prior objectives or party assembly | Generally freely approachable, subject to encounter conditions |
| Necessity | Required where defined by campaign | Optional individually |

Resources should be a consequence of adventuring. Gathering may occur as a finite discovery, not a repeatable work action. Main quests can involve exploration, investigation, rescue or defending the base. There is no constant campaign-wide countdown.

**Example:** discover a rumor of a cursed island; learn that a port is required; complete optional quests to obtain timber, stone and metal; build the port; launch the main expedition; complete a narrative milestone and level the party. This is an illustrative flow, not a finalized campaign.

## 03 — World and base

### Overworld

**CONFIRMED:** a finite hexagonal board supports individual movement, terrain, discoveries, obstacles, points of interest, traps, treasures, bonuses, enemies and quests. Terrain and character capabilities can affect movement. Structures can alter traversal. The board is revealed as characters explore.

Candidate terrain includes plains, forests, mountains, rivers, coasts and water. Exact movement costs, sight radius, terrain generation and nautical travel rules are **OPEN**. Shared party map discovery was proposed and is a working default, but the final visibility and information-sharing policy was not separately confirmed. Distinguish undiscovered, discovered and currently visible information where applicable.

### Base of operations

**CONFIRMED:** a shared settlement provides preparation, storage, recovery, crafting and functional construction. Buildings occupy predefined locations rather than arbitrary city-builder placement. Buildings may unlock quests, services or travel. Their visual representation should evolve with construction.

| Building candidate | Purpose |
|---|---|
| Port | Unlock maritime expeditions |
| Wall | Fortification and defense missions |
| Medical center | Treat injuries and illness |
| Forge | Craft and improve equipment |
| Academy | Research and knowledge advantages |
| Temple | Collective divine blessing and religious services; only one at a time |
| Market | Trade and resource exchange |
| Training ground | Military techniques and preparation |

Building roster, exact prerequisites, upgrade levels and costs are content specifications, not fixed balance. No workers, automatic production chains, farming economy or decorative building management in initial design. Defense scenarios may reflect the buildings the party has constructed. Constructing a new settlement building requires collective approval (section 04).

## 04 — Party and multiplayer

**CONFIRMED:** four characters are always present in the party, regardless of human player count. No AI-controlled companion is required for solo play. Balance major challenges against four characters, not the number of humans.

| Humans | Example character allocation |
|---:|---|
| 1 | 4 |
| 2 | 2 + 2 |
| 3 | 2 + 1 + 1 |
| 4 | 1 + 1 + 1 + 1 |

Separate physical input device, human participant, character identity and character assignment. One human can own multiple characters; a character has one assigned human controller at a time. Default distribution and manual reassignment should be supported. Device disconnection must not delete characters. A saved campaign can be resumed by a different number of humans with reassigned characters. Character profession and progress remain intact.

Local co-op uses one shared display and individual controllers. A single player must be able to navigate all four characters and inventories conveniently. Online co-op is future scope. Input ownership and turn ownership must remain distinct from camera and UI selection.

### Independence and participation

Each character has an individual position, turn, inventory and collection of rewards. Players may separate voluntarily and perform different activities: an engineer builds a bridge, a hunter investigates a forest, a physician returns to the settlement, and a soldier explores ruins. Characters can call others into missions; combat participation depends on location and encounter type. Major main missions and bosses require all four. Exact invitation radius, consent, movement/repositioning cost and rules for joining an already active encounter are **OPEN**; a radius-based invitation was proposed, not finalized. Do not allow diagnostic teleportation to become a production rule by accident.

### Collective decisions

**CONFIRMED.** Some decisions concern the whole party and need the approval of the participating human players. Votes belong to distinct humans, never to characters: one human who controls several characters has one vote, and a single player confirms once.

| Decision | Who decides |
|---|---|
| Construct a new settlement building, including a temple | Strict majority of the participating human players |
| Demolish the collective temple | Unanimity of the participating human players |
| Ordinary crafting with shared resources | The active player, subject to the existing authorization rules; no collective vote |
| Choose or change a character's patron | The human player who controls the character |

A strict majority is more than half: 1 of 1, 2 of 2, 2 of 3, 3 of 4. The vote concerns the construction itself, whatever the source of its materials. An approval applies to one specific proposal and is not a reusable permission: legality and resources are validated again before the decision is carried out, and an outdated proposal must not be executed. The authoritative rules enforce approval; an interface alone is not sufficient. Presentation is specified in section 10 of the UI/UX Design Document.

**OPEN:** the effect of disconnection, abstention and timeouts on a vote; approval of building upgrades, of demolishing buildings other than the temple, and of field structures. Do not silently add a timeout, a host override or a default vote.

## 05 — Professions and characters

**CONFIRMED:** eight initial profession concepts; repeated professions are allowed. Everyone can perform fundamental actions (build, heal, fight, craft, negotiate, explore), but efficiency, bonuses and techniques differ. Some special professional techniques are exclusive without blocking universal actions. All professions must be viable in combat. The party does not require a mandatory engineer, physician or soldier.

| Profession | Primary identity | Typical affinity |
|---|---|---|
| Engineer | Construction, mechanisms, repair, fabrication | INT, engineering and fabrication |
| Physician | Healing, injuries, illness, preparations | INT/WIS, medicine and herbalism |
| Philosopher | Reasoning, research, strategy, persuasion | INT/WIS/CHA |
| Soldier | Combat, protection, physical challenges | STR/CON, melee and defense |
| Hunter | Tracking, perception, survival, ranged combat | DEX/WIS |
| Priest | Religion, rituals, divine effects and curses | WIS |
| Merchant | Trade, negotiation, resources and contacts | CHA |
| Navigator | Orientation, travel, routes and maritime exploration | WIS and navigation |

Character creation combines profession-defined baseline attributes with a small allocation of additional player-selected points. Professions confer starting skills, affinities and distinct techniques. Characters can develop skills outside their profession. Exact starting equipment, skill lists and point budgets require content design.

### Appearance

**CONFIRMED:** in the MVP, each profession uses one iconic default appearance. Dynamic equipment, interchangeable weapons and the visual progression of equipment remain supported. Characters with the same profession are told apart by name, owner and selection indicators, not by cosmetic variants.

**FUTURE:** cosmetic character customization, such as hair, beard, face, body, skin tone and clothing colors. It is not part of the MVP. The existing modular character infrastructure is preserved.

### Unlockable professions

**FUTURE:** additional professions unlocked through campaign completion (e.g. Champion, Pyromancer, Artificer, Alchemist, Architect, Surgeon, Strategist, Sophist, Guardian, Archer, Tracker, Oracle, Smuggler, Diplomat, Corsair, Explorer). These are new selectable professions for future campaigns, not mandatory specialization trees or upgrades of existing characters. They should offer alternative playstyles rather than strictly greater power. The full roster is conceptual; the first playable slice may use a subset subject to MVP planning.

## 06 — Turn and time system

### Overworld

**CONFIRMED:** individual character turns in shared rounds. Movement points (MP) and action points (AP) are separate. Movement is influenced by dice; AP are independently allocated. Terrain, attributes, equipment, skills or effects may modify budgets and costs. Players may move and perform actions during their turns. No production action budget or movement roll formula is final.

**PROVISIONAL:** D6-based movement; an example diagnostic budget of five MP and two AP; plains cost one MP, forest two, mountains three. These are test values only. Exact minimum movement, rerolls, ordering, turn completion and whether unused points carry over are OPEN.

### Time pressure

**CONFIRMED:** mission-specific and narrative pressure. Free preparation is allowed when no timed objective is active. A discovered or triggered mission may have a deadline (e.g. defend a village within five days). Narrative milestones may activate threats. No constant escalating global threat. Divine wrath duration uses overworld rounds as a working design rule. The mapping between rounds and days and how combat time advances overworld deadlines are OPEN.

## 07 — Attributes, skills and dice

### Universal attributes

| Attribute | ID | Typical use |
|---|---|---|
| Strength | STR | Melee, lifting, physical obstacles |
| Dexterity | DEX | Accuracy, evasion, manipulation, traps |
| Constitution | CON | Health, resistance, survival |
| Intellect | INT | Engineering, fabrication, medicine, research |
| Wisdom | WIS | Perception, interpretation, knowledge, religion |
| Charisma | CHA | Trade, persuasion, diplomacy |

**CONFIRMED:** separate general attributes from skills and professional benefits. Base attributes plus player customization. The attribute modifier rather than raw attribute is the preferred check input.

**PROVISIONAL:** initial attribute scale 1–10 with possible later increases; four additional points, initial cap ten. Example baseline profiles (not equalized or production-balanced):

| Attribute | Engineer | Physician | Philosopher | Soldier |
|---|---:|---:|---:|---:|
| STR | 4 | 3 | 2 | 8 |
| DEX | 6 | 5 | 3 | 6 |
| CON | 5 | 5 | 4 | 8 |
| INT | 8 | 8 | 7 | 3 |
| WIS | 5 | 7 | 9 | 3 |
| CHA | 4 | 5 | 7 | 5 |

Illustrative modifier mapping: 1–2 → −2; 3–4 → −1; 5–6 → 0; 7–8 → +1; 9–10 → +2; 11–12 → +3; 13–14 → +4. The exact formula and range remain provisional.

### Skill catalog candidates

| Skill | Usual attribute | Affinity |
|---|---|---|
| Engineering, fabrication | INT | Engineer |
| Medicine | INT | Physician |
| Herbalism | WIS | Physician |
| Research | INT | Philosopher |
| Philosophy | WIS | Philosopher |
| Persuasion | CHA | Philosopher, merchant |
| Melee | STR | Soldier |
| Defense | CON | Soldier |
| Athletics | STR | Soldier |
| Marksmanship | DEX | Hunter |
| Tracking, perception | WIS | Hunter |
| Survival | CON | Hunter |
| Religion | WIS | Priest |
| Trade | CHA | Merchant |
| Navigation | WIS | Navigator |
| Stealth | DEX | Hunter |

### Hybrid dice system

**CONFIRMED:** use dice appropriate to each action, with transparent results and modifiers. Skill checks and attack accuracy use a D20-oriented model; damage dice vary by weapon; movement uses separate dice; weighted tables or percentile rolls can resolve random events. Healing may use treatment-dependent dice. Exact formulas are provisional.

```text
Skill check = D20 + attribute modifier + skill + applicable bonuses
Success threshold = encounter difficulty
Attack hit = D20 + relevant attribute modifier + applicable skill/bonuses
Damage = weapon or ability dice + applicable damage bonuses
```

Example: INT 8 (+1), engineering +4, tools +2 gives +7 total against difficulty 15. Before rolling, expose relevant modifiers and outcome chances where appropriate. Use the deterministic engine for gameplay, with individual rolls recorded. Keep animation randomness separate. Do not use hidden global randomness or client-supplied authoritative outcomes in future network play.

## 08 — Encounters and outcomes

**CONFIRMED:** encounters can have multiple approaches and up to five outcome categories. Not every action needs all five. Failure should sometimes generate a new situation rather than simply blocking progress.

| Outcome | Meaning | Example: bridge construction |
|---|---|---|
| Critical success | Goal achieved plus extra benefit | Save materials |
| Success | Goal achieved normally | Build bridge |
| Partial success | Goal achieved with complication | Spend additional materials |
| Failure | Goal not achieved, possible cost | Lose some materials |
| Critical failure | Significant negative consequence | Structural collapse or injury |

**PROVISIONAL resolution model:** natural 1 critical failure; natural 20 critical success; otherwise compare modified result to difficulty; a result up to three points below the threshold is partial success. Natural critical applicability, impossible checks, exact margins and consequences must be validated. Critical rules may vary by action. Prevent permanent campaign blockers from essential construction failures.

### Encounter categories and approaches

Examples include fallen trees (athletics), ancient traps (engineering), buried chests (perception), travelers (persuasion), injured strangers (medicine), inscriptions (research), altars (religion), bandits (combat), and creature tracks (tracking).

An encounter may offer several choices: skill checks, resource expenditure, combat, alternative route, retreat. A sphinx guarding a temple might be approached through philosophy, persuasion, perception, combat, an offering or withdrawal. A profession grants an advantage, not exclusive permission to pursue an approach. Each encounter defines prerequisites, choices, outcomes, rewards, state changes and any time constraints. Repeatability, encounter frequency and invitation mechanics remain open.

## 09 — Professional combat identity

**CONFIRMED:** all professions must have engaging combat roles and access to conventional weapons. Thematic weapons remain usable by others where practical, with affinity and attribute differences; exclusive techniques provide identity. Armor can have attribute-related penalties or requirements; mythological artifacts may have individual requirements. Do not make non-military professions spectators. Humor should arise through creative equipment and abilities within a largely epic world.

| Profession | Example weapons | Example techniques and role |
|---|---|---|
| Engineer | Hammer, handmade crossbow, fictional incendiary gadgets | Improvised defense, traps, temporary barricades; control and damage |
| Physician | Staff of Asclepius, fictional sedative darts, medicinal flasks, instruments | Side Effects, emergency stabilization; healing and debuffs |
| Philosopher | Heavy tome, bust of Socrates, staff, scrolls | Existential Crisis, Forceful Argument (book strike); mental debuffs and strategy |
| Soldier | Sword, spear, shield, axe, javelin | Hoplite Formation; protection and damage |
| Hunter | Bow, sling, hunting spear, nets | Predator Instinct; mark weak points, range and control |
| Priest | Ceremonial staff, censer, relics, sacred flame | Divine Judgment, Heretic mark; blessings and divine damage |
| Merchant | Spice barrels, coin sacks, oil amphorae, iron scales | Inflation, Irresistible Offer, Premium Pepper; control, distraction and indirect damage |
| Navigator | Harpoon, small anchor, fishing net, reinforced oar | Man Overboard, Boarding; repositioning and mobility |

These are fictional content concepts, not finalized recipes, abilities or stats. Fire-oriented abilities may exist in the base professions; the standalone Pyromancer profession is deferred.

### Systemic combinations

**CONFIRMED:** shared states and effects rather than hardcoded pairs of professions. Example combinations: merchant applies Flammable and priest ignites it; navigator pulls a target into soldier range; philosopher weakens a target for hunter; physician and engineer combine a fictional debuff with a projectile. Effects should be reusable and interactions documented.

Equipment rarity is approved conceptually: common, uncommon, rare, epic, legendary. Higher rarity can introduce interesting mechanics, not merely bigger stats. Illustrative philosopher equipment: rolled scroll, Tome of Aristotle, Bust of Socrates, The Last Word, The Ultimate Paradox. Exact rarity distribution and item catalog remain open.

## 10 — Resources, economy and inventory

**CONFIRMED:** resources are acquired from finite discoveries, side quests, combat loot, treasures, encounter rewards, trade and optional dismantling. No repeatable gathering loop, automated production or infinite resource stockpiling in character inventories. Material acquisition should reward adventure, not replace it.

| Basic resource | Purpose | Stack limit (provisional) | Per-character cap (provisional) |
|---|---|---:|---:|
| Wood | Buildings, tools, bows, ships | 10 | 20 |
| Stone | Buildings, walls, bridges | 8 | 16 |
| Metal | Weapons, armor, mechanisms | 5 | 10 |
| Herbs | Medicines and consumables | 10 | 20 |
| Textiles | Clothing, bandages, ropes | 10 | 20 |
| Drachmas | Trade, services, bribes | No slot | No practical cap |

Special materials (e.g. hydra blood, Nemean lion hide, nymph tears, fragments of divine lightning) have item-specific limits and uses in unique crafting or narrative objectives.

### Personal inventory and carrying capacity

Each character has an individual inventory, equipped items and currency. Use three independent constraints: total inventory slots, maximum stack size, and maximum total quantity per basic resource across all stacks. A character must not bypass the resource cap by creating multiple stacks. Equipment and unique items normally occupy individual spaces; compatible materials and consumables stack. A provisional backpack has 16 slots, with separate weapon, secondary equipment, armor and accessory slots.

Capacity limits are hard restrictions rather than movement penalties from weight. The player may accept part of a reward, trade with another character on the same hex, discard items to free slots, or leave excess resources at the discovery location for later retrieval. Never silently destroy mission rewards due to a full backpack. Exact reward overflow retention, quest-item exceptions, and storage capacity require specification. Returning to the base periodically should be meaningful, not compulsory after every encounter.

Potential equipment and attribute bonuses include reinforced backpacks, herb bags, tool belts, strength-based heavy material limits and merchant carrying advantages. Values and availability are provisional. No carts, pack animals, weight simulation or advanced logistics in MVP.

### Shared storage and trade

The base has a communal chest/warehouse. Characters physically at the base can deposit or withdraw materials. Base construction can consume resources directly from shared storage; field construction requires transported materials. Direct exchanges are possible between characters on the same hex. Individual currencies and personal inventory remain distinct from shared resources. The warehouse is not accessible remotely by default. Ordinary crafting may spend shared resources without a collective vote, subject to these access rules; constructing a new settlement building needs collective approval (section 04). Permission rules for any other spending of shared resources, and limits on withdrawals, remain open.

### Survival and upkeep

**CONFIRMED:** moderate survival mechanics: health, injuries, diseases, fatigue and rest; no mandatory hunger or thirst meters. Food may be a consumable, not a recurring obligation. Fatigue may reduce effectiveness after extended exploration; rest and medical services restore operational capacity. Camps provide a reason to recover in the field. No equipment durability, routine repairs, food spoilage or maintenance chores. Fatigue accumulation and recovery formulas are open.

## 11 — Crafting and construction

**CONFIRMED:** recipe-driven crafting with material requirements, relevant skill, difficulty, possible facility requirements and variable outcomes/quality. Anyone can attempt universal crafting and construction; professionals improve efficiency and probabilities. Equipment quality and recipe costs are data-driven, not fixed by this document.

Example (provisional): a bronze sword requires a forge and has difficulty 14. An engineer might use 3 wood + 2 metal with modifier +7; a soldier 4 wood + 3 metal with +3; physician 5 wood + 3 metal with +1. A critical success can improve quality, partial success can yield a basic version or additional cost, failure can consume some resources. These are balancing illustrations, not recipes.

### Construction categories

| Base structures | Field structures |
|---|---|
| Port, wall, forge, medical center, academy, temple, market, training ground | Bridge, camp, barricade, observation tower, shelter, altar, road repair |

Base buildings occupy predefined locations, unlock functions and can have a limited number of meaningful upgrades. Example wall progression: none → palisade → stone wall → fortified wall. Not every building requires multiple levels. Field structures modify traversal, recovery or tactical possibilities. No freeform city layout or automated supply chains. Construction should visually change the board/base where appropriate. New base buildings require a strict majority of the participating human players; approval of upgrades and field structures is open (section 04).

### Critical progression safety

Distinguish optional recipes/structures from campaign-essential requirements. An optional failure may consume resources and block the attempted result. A failed essential construction may cost materials, time or cause injury, but there must be a viable recovery route (alternative sources, replacement quests, or other authored recovery). Do not make a campaign unwinnable merely because a random roll exhausted its finite resource supply. This is distinct from explicit narrative defeat conditions. Exact recovery mechanism is a campaign content decision.

## 12 — Combat system

### Battlefield and participation

**CONFIRMED:** compact independent hexagonal arenas, with free tactical movement, obstacles, coverage, range, terrain effects, area attacks, traps, repositioning and environment interaction. The same logical hex engine can support overworld and combat with distinct rules. Compact arenas are the standard; larger arenas remain possible for exceptional encounters without introducing another ruleset. Provisional compact sizes: 19–37 hexes (radius 2–3); scale for exceptional encounters is a content decision. Target encounter durations require playtesting, not contractual limits.

| Encounter | Participants |
|---|---|
| Random encounter | Triggering character plus eligible invited allies |
| Ambush | Characters in the affected area |
| Side mission | Characters choosing to participate, within eligibility rules |
| Major main quest / campaign boss | All four characters |
| Base defense | All four, assembled beforehand |

Minor encounters may target fewer characters; major encounters are balanced for four, regardless of humans. Exact encounter invitation rules remain open (see section 04).

### Initiative and turn economy

**CONFIRMED:** individual initiative is rolled once at the start of combat and establishes the order for subsequent rounds. Provisional formula: D20 + DEX modifier. Tie-breaking, reinforcement insertion and effects that modify initiative are open.

Unlike overworld movement, combat uses predictable fixed movement and action budgets, modified by attributes, equipment and effects. No mandatory movement roll each combat turn. Movement and actions can be interleaved. Provisional baseline: 3 MP and 2 AP refreshed per turn.

| Action | Provisional cost |
|---|---:|
| Move one ordinary hex | 1 MP |
| Basic attack | 1 AP |
| Basic professional technique | 1 AP |
| Advanced professional technique | 2 AP |
| Consume item | 1 AP |
| Defend | 1 AP |
| Interact with environment | 1 AP |
| Sprint | 1 AP for 2 additional MP |
| End turn | Free |

Line of sight, coverage, movement through allies, opportunity attacks, disengagement, exact area shapes, reactions and terrain costs remain open. Fire friendly targets only where an ability explicitly allows friendly fire, with a clear preview/warning before confirmation.

### Attacks and damage

**CONFIRMED:** separate hit and damage rolls; a missed attack does not roll ordinary damage. Hit check uses D20 plus appropriate modifiers against Defense; damage uses weapon/ability dice plus bonuses. Physical strength is not mandatory for all weapons: thematic items may scale from INT, WIS, DEX or other relevant attributes. Critical behavior is provisional (natural 1 miss, natural 20 critical hit, double damage dice rather than the flat modifier). Non-attack abilities may use distinct outcome rules.

| Weapon | Illustrative damage | Affinity |
|---|---|---|
| Dagger | 1D4 | DEX |
| Bronze sword | 1D8 | STR |
| Spear | 1D8 | STR |
| Bow | 1D6 | DEX |
| Engineer hammer | 1D10 | STR |
| Philosophical tome | 1D6 | INT |
| Spice barrel | 1D4 + effect | DEX |
| Ceremonial staff | 1D8 | WIS |

### Defensive statistics and damage types

- **HP:** damage tolerance and recovery state.
- **DEF:** threshold for successful hits.
- **ARM:** mitigation after a successful hit.

This supports evasive but fragile hunters and armored but easier-to-hit soldiers. Illustrative hunter HP/DEF/ARM = 22/16/2; soldier = 34/12/6. Minimum damage of 1 on an ordinary successful damaging hit, except explicit immunities, is a provisional rule. Armor mitigation formula, resistance stacking and damage-type interactions require balance.

Basic damage categories: physical, fire, poison, psychic and divine. Enemies may resist or be immune to categories; special weapon properties may distinguish blunt damage without requiring a separate initial damage taxonomy. A statue may be immune to poison and susceptible to blunt strikes. Avoid excessive elemental complexity.

### Abilities and limits

**CONFIRMED:** universal action economy; no universal mana. Basic attacks consume AP; techniques may use AP plus cooldown; special abilities may have limited uses per battle or consume items. Examples (provisional): Forceful Argument 1 AP, no cooldown; Existential Crisis 1 AP, 2-round cooldown; Hoplite Formation 2 AP, 3-round cooldown; Premium Pepper 1 AP, 2-round cooldown; Divine Judgment 2 AP, once per battle; potion 1 AP and consumes item. Cooldown timing, stacking and refresh rules need definition.

### Status effects and systemic synergies

| State | Candidate effect |
|---|---|
| Burning | Periodic damage |
| Bleeding | Periodic damage |
| Poisoned | Periodic damage and potential penalties |
| Stunned | Temporarily unable to act |
| Confused | Accuracy penalty |
| Immobilized | Cannot move |
| Slowed | Reduced MP |
| Wet | Changes elemental interactions |
| Flammable | Susceptibility to fire |
| Protected | Damage mitigation |
| Vulnerable | Increased damage taken |
| Blessed | Temporary bonuses |
| Cursed | Temporary penalties |

Status effects have defined duration and may interact, be removed or enhanced. Use generic effect definitions rather than bespoke profession-pair code. Implement only the subset required by the first slice. Exact tick timing, stacking, immunity and dispel priorities are open.

### Downed, incapacitated and recovery

**CONFIRMED:** no permanent death in the initial standard difficulty. HP reaching zero creates a downed character unable to act. Allies have a limited opportunity to stabilize or revive; anyone may attempt this, with physician advantages. A character not rescued in time becomes incapacitated and leaves the active fight, but can recover afterward at the base with a cost or injury. If all participants are unable to continue and no valid recovery remains, the encounter is lost. Downed timer, revival HP and rescue costs are provisional/open. Do not remove a character permanently or force a human to spectate for the rest of a campaign.

### Tactical example

A soldier holds a minotaur's attention; a merchant applies an oil-based Flammable effect; a philosopher uses Existential Crisis to reduce accuracy; a priest triggers sacred fire; the minotaur attempts a charge. The actual order is determined by initiative. This demonstrates the intended cooperation, humor and environmental positioning, not a scripted encounter.

## 13 — Mythology and divine system

**CONFIRMED:** the protagonists are mortals, not demigods. Gods affect the story, exploration, personal progression and combat. Divine effects use shared modifier/status mechanisms where possible. Each campaign can introduce only the deities relevant to its story. Mythological creatures should have distinctive mechanics rather than being cosmetic variants.

### Individual patronage

A character may select one patron at creation or begin without a patron and establish a relationship later through discovery. Patron choice is independent of profession and belongs to the human player who controls the character; it is never a collective decision. Changing patron is possible, with loss of the previous patron's accumulated favor and benefits. Personal favor increases through relevant quests, offerings, sanctuaries and appropriate decisions; no automatic decay merely from elapsed rounds. Favor unlocks passive benefits and may be spent on divine interventions, creating a trade-off between retaining benefits and seeking immediate assistance.

**PROVISIONAL:** favor scale 0–100; benefit thresholds 25/50/75/100; example quest reward +15, intervention cost 10. Exact patron benefits, switching rules and thresholds are content/balance decisions. Personal patronage does not determine the collective temple and does not prevent a character from receiving its benefits.

### Collective temple and divine wrath

**CONFIRMED:** the base may have only one temple, dedicated to one god at a time. Constructing it grants specific bonuses to the entire party, regardless of individual patrons. A different temple requires demolishing the current temple and constructing a new one. Demolition immediately removes the previous blessing and triggers a temporary collective punishment from the abandoned god. The punishment reflects that deity's domain and may change world traversal, combat or other systems. Starting without a temple does not invoke wrath. Constructing a temple requires a strict majority of the participating human players, like any new settlement building; demolishing it requires their unanimity (section 04).

| God | Domain | Candidate collective blessing | Candidate wrath after demolition |
|---|---|---|---|
| Zeus | Power, authority, sky | Divine resistance and leadership | Storms block routes or reduce mobility |
| Ares | War, strength | Improved physical damage | Enemies gain attack bonuses |
| Athena | Wisdom, strategy | Knowledge and strategic checks | Increased intellectual check difficulty |
| Poseidon | Sea, storms | Safer, more efficient sea travel | Temporary maritime restrictions or storms |
| Hephaestus | Forge, creation | Reduced crafting and construction costs | Increased material costs or crafting difficulty |
| Hermes | Travelers, trade | Movement and trading advantages | Reduced mobility or worse prices |
| Apollo | Light, healing | Improved healing and rest | Reduced healing received |
| Artemis | Hunt, nature | Perception and exploration radius | More hostile wilderness encounters |
| Hades | Underworld, death | Resistance to curses | Underworld creatures or temporary curses |
| Dionysus | Celebration, madness | Favorable random events and bonuses | Chaotic events and unpredictable conditions |

Zeus and Ares punishments are explicit user examples; the remaining effects are approved conceptual candidates, not exact production definitions. Favor-generating actions should reflect each god's domain (leadership for Zeus, prudent decisions for Athena, victories for Ares, maritime feats for Poseidon, creation for Hephaestus, exchange/travel for Hermes, hunting for Artemis, healing for Apollo, appropriate underworld actions for Hades, and celebration or chaos for Dionysus).

**Working policies:** clear warning about wrath before a demolition is approved, temporary duration measured in overworld rounds, no automatic cancellation by building a new temple or rebuilding the old one, no permanent campaign lockout. Multiple simultaneous wrath effects and optional appeasement through offerings or quests were proposed; exact stacking, cancellation, duration and recovery rules remain to be specified.

Example: a party initially builds a temple to Hephaestus for construction. Later a maritime chapter makes Poseidon's temple attractive. Demolishing Hephaestus's temple removes its blessing and temporarily raises crafting costs; the new temple grants Poseidon's benefit but does not immediately remove the earlier punishment.

### Sanctuaries, blessings and curses

Discoverable sanctuaries outside the base can belong to different gods and grant offerings, rituals, quests or benefits without changing the collective temple. Examples: Hermes movement, Athena knowledge, Ares physical damage, Apollo healing, Hephaestus crafting, Artemis vision. Curses may follow encounters, narrative decisions, hostile creatures or failed rolls: Poseidon's wrath, Dionysian confusion, reduced healing, reduced offense, or temporary inability to request divine intervention. Priests have advantages in removing curses; other professions may seek temple assistance.

### Mythological bestiary and relics

| Creature candidate | Signature mechanic |
|---|---|
| Minotaur | Charges and physical strength |
| Medusa | Petrification |
| Cyclops | Heavy attacks and obstacles |
| Hydra | Regeneration and poison |
| Sphinx | Riddles and mental attacks |
| Cerberus | Multiple attacks |
| Centaur | Mobility and ranged combat |
| Harpy | Aerial movement |
| Chimera | Elemental attacks |

Conventional enemies (bandits, rival soldiers, pirates, wolves, boars, mercenaries) provide ordinary encounters; major mythological foes should be memorable. Candidate relics: Shield of Achilles (protection), Sandals of Hermes (mobility), Thread of Ariadne (hidden routes), Bow of Artemis (accuracy), Hammer of Hephaestus (crafting), Lyre of Orpheus (mental effects), Helmet of Hades (concealment). These are content proposals; relics should provide distinctive mechanics, not only higher stats.

Example divine side quest: discover Hephaestus's abandoned forge, approach bronze guardians through repairs, research, ritual, battle or a material offering; receive materials, a recipe, divine favor, a relic or a follow-up quest depending on resolution. No specific campaign content is finalized here.

## 14 — Campaigns and progression

**CONFIRMED:** independent narrative campaigns, each with its own map, main objectives, optional adventures and antagonists. Examples include The Labyrinth of Crete, The Gorgon's Curse, Gates of the Underworld and Wrath of Olympus. These are candidate concepts, not approved production stories.

### Campaign progression

Main narrative milestones level all four characters simultaneously. No experience grinding through side quests, and no character-level divergence caused by individual encounters. Level-ups may grant attribute points, skill points, maximum HP and additional professional techniques; exact unlock schedules and allocation budgets are provisional.

Campaign-local state (levels, attributes, gear, resources, buildings and divine favor) resets when starting a new campaign. Permanent progression is horizontal: new selectable professions, campaigns, achievements, cosmetics and weapon appearances may be unlocked. Cosmetic customization is FUTURE and not part of the MVP (section 05). Do not grant permanent stat or power bonuses that make future campaigns inherently easier. Do not carry equipment or materials into a new campaign.

| Campaign scale | Provisional duration | Provisional progression |
|---|---|---|
| Tutorial | 30–60 min | Levels 1–2 |
| Short | 2–4 hours | Levels 1–5 |
| Standard | 6–10 hours | Levels 1–10 |
| Extended (future) | 12–20 hours | To be defined |

Initial target: one short campaign and a tutorial. The vertical slice is a smaller validation experience, not necessarily the whole campaign. All time and level targets require playtesting.

### Semi-procedural worlds

**CONFIRMED:** campaigns define fixed narrative/geographic anchors, with variable secondary content. Preserve authored story structure while using seeded variation for replayability.

| Fixed anchors | Variable content |
|---|---|
| Base location, main regions, critical narrative locations | Secondary terrain, side quests, encounters, treasures, sanctuaries, secondary enemies and rewards |

A campaign seed reproduces generation under the same algorithm/content version and relevant inputs. Validate generated worlds for reachability, required resources and quest prerequisites; never generate an impossible campaign through missing essential content. Preserve seed and resolved game state when saving. Exact generator, map size and placement constraints are open.

## 15 — Victory, defeat, difficulty and saves

### Victory

**CONFIRMED:** victory is campaign-specific and narrative-driven. Objectives may include reaching a destination, defeating a mythological foe, defending the settlement, resolving a mystery, rescuing characters or resolving divine conflict. The campaign may combine objectives. Completion shows a summary, statistics and earned unlocks where applicable.

### Defeat and recovery

Distinguish encounter defeat, quest failure and campaign defeat. Minor combat losses may cause withdrawal, injury, fatigue, loss of some materials or currency, or return to base. Failed side quests may lose rewards and change the world without ending the campaign. Timed quest failure follows its authored consequences. Critical narrative failure, destruction of the base or losing certain main encounters may end the campaign; some encounters may allow recovery and retry. Avoid random deletion of important weapons or relics as ordinary defeat penalties. Recovery rules must preserve the four-character party and avoid excluding a human for the remainder of a session. Exact defeat penalties, retry conditions and recovery paths are authored and balanced per encounter/campaign.

### Difficulty

**CONFIRMED — latest decision:** one standard difficulty for the MVP and initial release. No difficulty selector, difficulty switching, alternative difficulty profiles, or permanent death. Balance around four characters, with one to four humans. Minor encounters may use smaller participant groups as designed. Alternative modes (Explorer, Hero, Hardcore/Mortal) are deferred possibilities, not commitments; revisit only after playtesting demonstrates a need. Earlier proposals to switch difficulty during a campaign are superseded.

### Campaign completion and statistics

Show campaign duration, rounds, quests completed, exploration percentage, battles won, final level and unlocked content where applicable. Humorous individual statistics may include most critical failures, rescues received, resources wasted, enemies confused, wealth accumulated and favored-by-the-gods awards. Exact tracking and reward rules are content specifications. Example unlock: Champion as a future selectable profession, not an immediate class conversion.

### Save and resume

**CONFIRMED:** campaigns may span multiple sessions; multiple campaign saves, autosaving at turn boundaries and important events, and manual saving outside combat or unresolved encounters. Resuming may change the number of humans and reassign characters; professions, character progression and campaign state remain intact. Do not bind saves to a particular controller or participant configuration.

Persist sufficient logical state to continue consistently: campaign/content version, seed and relevant RNG state, map and exploration, four characters, inventories/equipment, quest states, base structures, divine favor and wrath, time/turn state and other active effects. Technical save schema, storage location, atomicity, recovery and migration policy belong to a later implementation specification. Clarify whether autosave at combat turn boundaries implies mid-combat resume before implementation; manual saves during combat remain excluded. Do not introduce difficulty-switch fields as gameplay controls in the initial release.

## 16 — Initial scope and implementation guardrails

### Initial product vs. vertical slice

The approved design is the target game, not a commitment to implement every feature simultaneously. First build an end-to-end vertical slice: explore, discover a quest, resolve an encounter or combat, obtain finite resources, return to base, deposit or use resources, construct a functional upgrade, and complete a narrative objective. Always use four characters and support one to four humans. The subsequent MVP targets a short campaign and tutorial, at a single standard difficulty. The exact subset of professions, terrain, enemies, buildings, divine systems, skills and items must be determined in the separate MVP Scope document. Do not silently remove confirmed features from the broader product design just because they are absent from the slice.

### Future / non-goals

- Future: online co-op, unlockable professions beyond the initial eight, extended campaigns, optional alternate difficulties if needed, advanced logistics, expanded content, and cosmetic character customization (section 05).
- Non-goals for initial development: in-campaign specialization trees, AI companions for solo play, dynamic balance by human count, mandatory hunger/thirst, equipment durability, freeform city building, automated farming, infinite repeatable gathering, universal mana, permanent character death, multiple simultaneous collective temples, difficulty selection.

### Engineering context (informative, not repository verification)

The established technical direction is a TypeScript monorepo with pnpm/Turborepo; React/Vite/Three.js/React Three Fiber/Drei/Zustand frontend; NestJS/Socket.IO backend; PostgreSQL/Prisma persistence; shared pure TypeScript game-core, game-content and contracts. Existing work described in the conversation includes input/device assignment, fullscreen/PWA/display settings, Blender offline asset tooling and Asset Studio, hex board/pathfinding/exploration engine, rendering/camera, deterministic dice/RNG and an integration sandbox task. Actual implementation status and API contracts must be inspected in the repository.

Keep rules independent of rendering, device APIs and infrastructure. Use configurable content definitions for professions, items, abilities, quests, encounters, terrain, recipes, deities and campaign requirements. Separate authoritative logical state from transient animations and UI. Future online play should resolve gameplay commands and randomness authoritatively, not trust client dice results. Blender is offline tooling; exported runtime assets must load without Blender. The server may run on a headless homelab while clients render locally and own their physical controllers.

Do not promote sandbox movement budgets, placeholder character models, diagnostic maps, debug visibility, temporary input bindings or mock data into final gameplay without explicit design approval. Preserve the existing architecture unless an approved technical change is needed. Agents must consult this GDD and relevant technical specifications, record deviations, and avoid inventing product rules to fill gaps. Tests should exercise deterministic outcomes, ownership, resource conservation and valid state transitions.

## 17 — Open decisions and validation checklist

The conceptual design is approved. The following is an explicit backlog of details that must be specified or validated before their production implementation, not a reason to reopen the entire GDD.

| Area | Open specification / validation |
|---|---|
| Overworld | Board sizes, terrain costs, visibility sharing and radius, movement rolls, AP allocation, turn order, round/day relationship |
| Party | Invitation radius, consent, repositioning, mid-encounter joining, controller handoff behavior; disconnection, abstention and timeouts in collective votes |
| Characters | Balanced base stats for all eight professions, creation point budget, skill ranks and level progression, exact initial loadouts |
| Dice | Difficulty ranges, critical eligibility, partial success thresholds, modifier bounds, probability presentation |
| Encounters | Trigger frequency, repeatability, choice schemas, timed mission activation, overflow reward retention |
| Inventory | Final slot/stack/cap numbers, storage capacity, equipment bonuses, quest-item exceptions, shared spend permissions beyond crafting and new settlement buildings, withdrawal limits |
| Economy | Prices, reward distributions, crafting costs, material losses, recipe quality, finite resource recovery guarantees |
| Base | Building roster per campaign, unlock prerequisites, upgrade effects, construction timing, defense interactions; approval of upgrades, of field structures and of demolishing buildings other than the temple |
| Survival | Health formulas, fatigue/rest/injury/disease durations and consequences |
| Combat | Arena sizes and placement, MP/AP costs, initiative ties, occupancy, line of sight, cover, disengagement, AoE previews, enemy AI, damage/armor/resistance formulas, status timing, cooldowns, revival and retreat |
| Divine | Patron benefits and favor thresholds, temple costs, exact wrath effects/durations/stacking, appeasement |
| Campaigns | First campaign narrative, quest graph, milestone count, generation constraints, difficulty balance, unlock conditions |
| Saves | Save format/versioning, mid-combat resume policy, persistence implementation, RNG and state restoration |
| Art/UI | Specified in the Art Direction and UI/UX Design Documents. Their provisional values, controller mapping and TV readability require validation |

### Product acceptance scenarios

1. Start a campaign with one, two, three or four humans; exactly four characters exist and all remain controllable.
2. Two characters of the same profession can differ through creation choices; a non-military character can contribute meaningfully in battle.
3. Characters explore separately, discover finite encounters and gain resources without repetitive gathering.
4. A full inventory cannot exceed its per-resource caps even if slots remain; overflow is recoverable and the base supports depositing resources.
5. A main quest requires a functional construction; optional quests provide preparation materials; failure cannot silently exhaust all viable paths to the required structure.
6. A narrative milestone levels all four characters; side quests do not enable experience grinding.
7. A compact combat arena supports initiative, movement, actions, attack and damage resolution, professional techniques, environmental interaction and shared statuses.
8. A downed character can be rescued or treated later; a standard campaign does not permanently delete a character.
9. A single collective temple grants its blessing to all characters; demolition removes that blessing and applies temporary wrath; a new temple does not automatically clear the old wrath under the working policy.
10. Save and resume a campaign with a different number of humans without losing character ownership flexibility or game progress.
11. A new campaign resets campaign-local power and retains eligible horizontal unlocks; no difficulty selector exists in the initial release.
12. Same seed and equivalent versioned inputs produce reproducible random outcomes; generation respects narrative anchors and progression feasibility.

### Next deliverables

1. `docs/art-direction/ART_DIRECTION_DOCUMENT.md` — visual identity and production asset guidance. **Approved.**
2. `docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md` — controller-first UI, shared-screen flow, HUD and accessibility. **Approved.**
3. `docs/planning/MVP_SCOPE.md` — explicit feature/content scope and vertical slice acceptance criteria.
4. `docs/planning/FIRST_CAMPAIGN.md` — narrative, map anchors, quests, encounters and reward economy.
5. `docs/planning/IMPLEMENTATION_ROADMAP.md` — implementation dependencies, agent ownership, tests and milestones.

---

**End of Game Design Document v1.1.** All numerical examples are provisional unless explicitly marked otherwise; later approved changes should be versioned in this document before implementation.
