# Gameplay Sandbox II

A development-only page, `/gameplay-sandbox`, where one [campaign](CAMPAIGN_COORDINATOR.md) plays every gameplay system
together: exploration, encounters, combat, construction, effects, gods, quests and saving.

**It is a technical slice, not the game.** The content is diagnostic, all numbers are provisional, and the panels are not a
design for the interface: that is the subject of the [UI/UX Design Document](ui-ux/UI_UX_DESIGN_DOCUMENT.md). The
[Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md) stays as it was.

![The start](images/gameplay-sandbox/start.png)

## Playing it

1. Run `pnpm dev` and open <http://localhost:5173/gameplay-sandbox>, or follow the link on the diagnostics page. Neither
   PostgreSQL nor the backend is needed.
2. Choose a character on the right. "Pass until the next turn of …" ends the turns before theirs with ordinary commands.
3. Click a tile, and press "Move here". A purple diamond marks the tile of an encounter, and its name stands below it. On the left stand the actions, encounters, plans and votes for this character.

Every button sends a command. What the rules would answer now stands below it, and it can be pressed anyway: a refusal shows
that nothing changed. "Human players" starts again with one to four people, who share the four characters.

| Stage                  | To see it                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| Preparation            | Equip Kleon, collect the supplies, deposit resources                                       |
| Exploration            | Walk. Tiles are discovered                                                                 |
| Encounter with a check | Walk to `q 0, r 1` and read the inscription                                                |
| Combat                 | Walk to `q -2, r 0`, choose companions, fight                                              |
| Consequences           | After the combat, exploration goes on where it was, and the encounter has its outcome      |
| Settlement             | Propose the temple of Zeus, let the players vote, start it, work on it                     |
| Gods                   | Propose its demolition. All players have to agree. The blessing ends, and the wrath begins |
| Progression            | Build the harbor. The milestone of the main line raises the level                          |
| Restoration            | Save, go on, restore. "Replay and compare" plays all commands again from the start         |

"Stages" on the right shows which were reached, from the events that happened.

![An encounter, on its own tile](images/gameplay-sandbox/encounter.png)

![The temple of Zeus, and the plans of the settlement](images/gameplay-sandbox/temple.png)

![A combat](images/gameplay-sandbox/combat.png)

![The wrath of Zeus](images/gameplay-sandbox/wrath.png)

## Diagnostic shortcuts

The box with the dashed border holds directives of the host: poison, harm, heal, pass a round, block a tile, withdraw from a
combat. No player can do these, and they are separate from commands in the code too (`direct` and `send` in the store).

## What is a stand-in

| Shown                              | Really                                                           |
| ---------------------------------- | ---------------------------------------------------------------- |
| Engineer, physician, priest        | The approved philosophers. No approved miniature exists for them |
| Bandits                            | The approved soldier with a red ring                             |
| The temple at `q -1, r 1`          | Its site has no coordinate. The place is only drawn              |
| Harbor, bridge and other buildings | Labels or the panel                                              |
| Water, rock                        | Coloured prisms of the board renderer                            |
| Moves                              | A straight line to the goal, not the way that was paid           |

Attacks have no animation. Votes of all players are given on one screen.

## Code

`apps/web/src/diagnostics/gameplay`. It contains no rules: everything shown comes from the projections of the campaign.

| File                     | Contents                                                                  |
| ------------------------ | ------------------------------------------------------------------------- |
| `diagnostic-campaign.ts` | Rules, start, and one step of a campaign                                  |
| `gameplay-store.ts`      | The campaign, its commands and events. Only `send` and `direct` change it |
| `scene-view.ts`          | What the scene shows of a campaign                                        |
| `GameplayScene.tsx`      | Board renderer, atmosphere and models, shared with the Golden Scene       |
| `panels/`                | The panels                                                                |

The scenario itself is `DIAGNOSTIC_CAMPAIGN` in `packages/game-content/src/campaign`.

## Tests

- `apps/web/src/diagnostics/gameplay/GameplayPage.test.tsx`: the page and its store.
- `e2e/tests/board/gameplay-sandbox.spec.ts`: plays the stages in a browser. Run it with
  `pnpm --filter @mortal-odyssey/e2e test:e2e:board` after `pnpm build`.
