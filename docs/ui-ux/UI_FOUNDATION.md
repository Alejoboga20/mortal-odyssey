# UI foundation

How the interface of the game is built: tokens, layout, focus, players, hints and components. The
[UI/UX Design Document](UI_UX_DESIGN_DOCUMENT.md) says what the interface must be, and this document says which code
does it. No screen of the game exists yet. The components are ready for them, and `/ui-foundation` shows them.

![Buttons, a list and windows](../images/ui-foundation-controls.png)

**Three rules:**

1. Import from `src/game-ui/index.ts` only. If something is missing there, add it there.
2. Components show what they are given. Costs, probabilities, results and permissions come from the game's rules.
3. Name a command, never an action, a button or a key.

## Architecture

```mermaid
flowchart LR
  input[input system<br/>actions per player] --> navigation[navigation<br/>scopes, owners, focus]
  navigation --> components[components]
  view[state from the rules] --> components
  components -->|onPress, with the player| screen[screen]
  screen -->|command| rules[rules]
  components --> feedback[feedback cues] --> sounds[sounds]
  settings[presentation settings] --> tokens[tokens.css] --> components
  settings --> sounds
```

| Path                            | Responsibility                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `src/styles/tokens.css`         | Colors, type, durations, layers, the look of the focus                         |
| `src/styles/fonts.css`          | Loads the fonts from `public/fonts`                                            |
| `src/settings/presentation.ts`  | Motion, animation speed, volume. Persisted                                     |
| `src/settings/motion.ts`        | Whether and how fast things move                                               |
| `src/audio`                     | Feedback cues, and the sounds for them                                         |
| `src/game-ui/navigation`        | Scopes, regions, focus, commands, owners                                       |
| `src/game-ui/hints`             | Which control to show for what                                                 |
| `src/game-ui/layout`            | Screen, header, panels, HUD, overlays, windows, scrolling                      |
| `src/game-ui/controls`          | Buttons, cards, tabs, grids, lists, options, action bar                        |
| `src/game-ui/icons`             | The icons                                                                      |
| Other folders of `game-ui`      | `character`, `inventory`, `narrative`, `settlement`, `multiplayer`, `feedback` |
| `src/diagnostics/ui-foundation` | The showcase and its invented values                                           |

`ApplicationShell` starts all of it with `useGameUi()`. Decisions are in
[ADR 16](../adr/0016-interface-foundation.md).

## Tokens

`tokens.css` is the only place with colors, sizes and durations of the interface. Tailwind turns them into classes.

| Kind      | Classes                                                                                     |
| --------- | ------------------------------------------------------------------------------------------- |
| Surfaces  | `bg-canvas`, `bg-panel`, `bg-elevated`, `bg-paper`, `bg-paper-inset`                        |
| Meaning   | `bg-health`, `bg-movement`, `bg-action`, `bg-success`, `bg-divine`, `bg-curse`, `bg-danger` |
| Text      | `text-content`, `text-content-muted`, `text-accent-text`, `text-health-text` and so on      |
| Ownership | `bg-player-1` to `bg-player-4`, always together with the player's sign                      |
| Rarity    | `border-rarity-common` to `border-rarity-legendary`, always together with the dots          |
| Lines     | `border-line`, `border-control-line`, `border-surface-line`                                 |
| Shape     | `rounded-control`, `rounded-panel`, `shadow-panel`, `shadow-modal`                          |
| Durations | `--duration-quick`, `--duration-normal`, `--duration-slow`                                  |
| Layers    | `--layer-hud`, `--layer-overlay`, `--layer-modal`, `--layer-notification`                   |

**Text colors differ from the palette.** Health, movement, success, curse, danger and disabled of the approved palette
are below 4.5:1 on a panel. The palette is unchanged and used for bars, signs and borders. Text uses a lighter relative,
or a darker one on parchment. `data-surface="paper"`, which `Panel surface="paper"` sets, switches all of them.
`config/tokens.test.ts` checks every text on every surface, and that the palette is still the approved one.

### Typography

| Class            | Font, size at 1080p | For                         |
| ---------------- | ------------------- | --------------------------- |
| `type-title`     | Cinzel, 56 px       | The title of the game       |
| `type-screen`    | Cinzel, 36 px       | Title of a screen           |
| `type-panel`     | Cinzel, 26 px       | Title of a panel or card    |
| `type-body`      | Inter, 20 px        | Reading                     |
| `type-control`   | Inter, 22 px        | Buttons and options         |
| `type-secondary` | Inter, 17 px        | Explanations                |
| `type-hud`       | Inter, 18 px        | Values and short labels     |
| `numeric`        |                     | Added to values that change |

Both fonts are served by the application, with their license (SIL OFL 1.1) next to them in `public/fonts`. They cover
Latin and extended Latin, not Greek. The files come from the `@fontsource-variable` packages, which are no dependency.
The sizes are provisional until someone sees them on a television. Everything is in `rem`, so the interface scale and
large screens work as [DISPLAY_SYSTEM.md](../DISPLAY_SYSTEM.md#interface-size) describes.

![Tokens](../images/ui-foundation-foundations.png)

## Layout

| Component        | Use                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------- |
| `GameScreen`     | The frame of every screen, inside the shell. `isTransparent` shows the board behind it |
| `ScreenHeader`   | Title, and tabs or whose turn it is                                                    |
| `Panel`          | `dark` for operations, `elevated` above others, `paper` for narration and outcomes     |
| `HudLayout`      | Puts parts of a HUD at the edges. The gaps let the pointer through                     |
| `Overlay`        | A panel at the side. The rest stays usable                                             |
| `Modal`          | A window that must be dealt with first                                                 |
| `ScrollRegion`   | Content longer than the screen. Follows the focus                                      |
| `ScrollableText` | Long text with nothing to press. Takes the focus, and up and down scroll               |

![A HUD, the party and a character](../images/ui-foundation-party.png)

## A screen

```tsx
export function StorageScreen({ items, onClose }: Props) {
  const [selected, setSelected] = useState(items[0]?.id);
  return (
    <GameScreen
      id="storage"
      header={<ScreenHeader title="Storage" />}
      hints={[
        { subject: 'confirm', label: 'Choose' },
        { subject: 'cancel', label: 'Close' },
      ]}
      onCancel={onClose}
    >
      <ScrollRegion className="size-full px-(--screen-margin)! py-6!">
        <ItemGrid
          label="Items"
          columns={6}
          slots={items}
          selectedId={selected}
          onChoose={setSelected}
        />
      </ScrollRegion>
    </GameScreen>
  );
}
```

That is all it takes for controllers, keyboard and mouse, for a visible focus, and for returning to the same item.

## Focus navigation

`navigation` in `navigation-system.ts` is one system for the whole application. It listens to the
[input system](../INPUT_SYSTEM.md) and has no loop of its own.

- **Scope** (`FocusScope`, `GameScreen`, `Modal`): a part of the interface with its own focus and owner. The scope on
  top gets the input first. An inactive one is shown, but gets none.
- **Region** (`FocusRegion`, and every grid, list, tab row and action bar): elements that belong together. A direction
  stays among them while one is ahead. `enterAt` and `remembersFocus` say where the focus goes on entering.
- **Element** (`FocusableButton`, `FocusableCard`, `OptionRow`, or `useFocusable` for something new).

**Where a direction goes:** to the neighbor that the element names, then to the closest one straight ahead in its region,
then outside the region. Positions on the screen decide, not the order of the document. Nothing wraps around.

**When things change:** a removed or disabled element passes the focus to the closest one, first in its region. New
elements never take it. An empty scope gives it to the first element that arrives.

**Presses:**

- Held directions repeat after 400 ms. Confirming and every other command never repeat.
- When scopes change, everything pressed ends and is ignored until it is let go. So the button that opens a window, or
  that ends a turn, does nothing in what comes next.
- React has finished a press before the next one is delivered, so a second press never meets the old screen.
- The browser's focus follows, for screen readers and the keyboard. Enter on a focused element is the browser's own
  click, and only that. Tab also works, and stays inside a window.

### Public functions

| Function                               | Use                                                                 |
| -------------------------------------- | ------------------------------------------------------------------- |
| `useFocusable(options)`                | Makes a new kind of control part of the navigation                  |
| `useCommand(command, handler, owner?)` | A command of the scope, whatever has the focus. `null` turns it off |
| `commands={{ context: … }}`            | A command of one element, while it has the focus                    |
| `navigation.focus(scope, element)`     | Moves the focus, for example to a problem                           |
| `navigation.gameplayInput(slot)`       | A player's input for the board, neutral while the interface uses it |
| `navigation.isCapturing(slot)`         | Whether the interface uses it                                       |
| `useNavigationState(selector)`         | Observes the focus and which scopes are live                        |

| Command       | Controller | Keyboard | Action           |
| ------------- | ---------- | -------- | ---------------- |
| `confirm`     | A          | Enter    | `CONFIRM`        |
| `cancel`      | B          | Escape   | `CANCEL`         |
| `context`     | X          | X        | `CONTEXT_ACTION` |
| `inventory`   | Y          | I        | `OPEN_INVENTORY` |
| `previousTab` | LB         | Q        | `PREVIOUS_TAB`   |
| `nextTab`     | RB         | E        | `NEXT_TAB`       |
| `overview`    | View       | P        | `PAUSE`          |
| `pause`       | Menu       | M        | `MENU`           |

The mapping is provisional. `navigation/commands.ts` is the one place that connects commands with actions. The names
of the last two actions are older than the mapping of the design document, which is why they look swapped.

A board uses `gameplayInput(slot)` instead of `inputSystem.player(slot)`. X and Y also produce `PRIMARY_ACTION` and
`SECONDARY_ACTION`, which the Board Sandbox uses, so listen to one of the two and not to both.

## Windows

Render a `Modal` to open it, and stop rendering it to close it. Everything behind it, the board included, gets no input
and is `inert`. Closing returns the focus to where it was. Several stack, and B closes the one on top.

- Without `onCancel`, B does nothing. Then the window needs a button.
- `ConfirmationDialog` asks one person. With `isDestructive` the focus starts on cancelling. With `isPending` neither
  button works, so nothing is sent twice.
- `CollectiveApproval` asks the group.

![A window](../images/ui-foundation-window.png)

## Who may act

Every scope has an `owner`: `'anyone'`, or the slots of the players who may operate it. It comes from the game's state.
Input from anyone else does nothing: no focus, no press, no click. The keyboard and mouse belong to the player who has
their slot, or to nobody.

```tsx
<FocusScope owner={[slotOfActivePlayer]} isActive={isTheirTurn}>
  <ActionBar label="Actions" actions={actions} onAction={(id, { player }) => send(id, player)} />
</FocusScope>
```

- `onPress` receives `{ player, deviceId }`. Send the player with the command.
- **This is no permission check.** It keeps the interface honest, and the rules must check again.
- A slot is a seat at this screen, not a participant and not a character. A session relates them, at the edge of the
  screen: see [ADR 13](../adr/0013-gameplay-session.md). One player may control several characters.
- `cursors="each"` gives every owner a focus of their own, marked with their number and sign. For choices at the same
  time, such as votes.
- A command may have another owner than its scope: `useCommand('pause', open, 'anyone')`.

![Everyone chooses with a focus of their own](../images/ui-foundation-simultaneous.png)

`CollectiveApproval` shows the proposer, every human player's answer, how many approvals it takes and why. It never
decides that a vote has ended: `status`, `required` and `mayRespond` come from the rules. What a disconnected player,
an abstention or a time limit mean is undecided, so `note` only shows what the rules say.

![A vote of three players](../images/ui-foundation-approval.png)

## Controller hints

`ControllerHint` and `HintBar` show the controls of the device used last, from the current bindings: Xbox or
PlayStation signs, or keys. Only presses change it, not a drifting stick or the mouse passing by. Before any press they
show a controller. With one `owner`, they show the device of that player, whatever the others touch. Hints of commands
can be clicked.

## Presentation settings

| Setting                                | Values                  | Where                     |
| -------------------------------------- | ----------------------- | ------------------------- |
| Motion                                 | system, reduced, full   | `usePresentationSettings` |
| Animation speed                        | 1, 1.5, 2 (provisional) | `usePresentationSettings` |
| Volume: all, effects, music            | 0 to 100 %              | `usePresentationSettings` |
| Interface scale, quality, render scale | See DISPLAY_SYSTEM.md   | `useDisplayPreferences`   |

They never change a result or a rule. In styles, use the duration tokens, which are 0 with reduced motion. For a timer,
use `presentationDuration(ms)`. Without motion the same information appears at once.

`useRollPresentation` shows a result that already exists: rolling, revealed, completed. `skip` ends it. The component
adds nothing up: `total` is what the rules say.

**Feedback:** the navigation and the controls emit the cues `navigate`, `confirm`, `cancel`, `invalid`, `open` and
`close`. A screen emits `notify` with `emitFeedback`. The sounds are computed placeholders. There are no audio files and
no music.

## Components

| Group       | Components                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------ |
| Controls    | `FocusableButton`, `FocusableCard`, `FocusableGrid`, `ScrollableList`, `Tabs`, `OptionRow`, `ActionBar`            |
| Hints       | `ControllerHint`, `HintBar`                                                                                        |
| Characters  | `CharacterCard`, `PartyStrip`, `PlayerIndicator`, `HealthBar`, `MovementPoints`, `ActionPoints`, `StatusIndicator` |
| Inventory   | `ItemSlot`, `ItemGrid`, `ItemDetails`, `ItemComparison`                                                            |
| Narration   | `EncounterCard`, `ChoiceCard`, `RollBreakdown`, `OutcomeDisplay`, `QuestEntry`                                     |
| Settlement  | `ResourceCost`, `BuildingCard`, `RecipeCard`, `DeityCard`, `FavorMeter`, `WrathWarning`                            |
| Multiplayer | `ReadyState`, `CollectiveApproval`                                                                                 |
| Messages    | `ConfirmationDialog`, `Notification`, `NotificationList`, `ErrorMessage`                                           |
| Other       | `Icon`                                                                                                             |

**Three states that differ:** `isDisabled` removes something from the navigation. `unavailable="Needs a forge"` keeps
it, shows a lock and says why; prefer it. `isPending` waits for the last press.

**Focus is not selection:** the focus is a gold outline and another surface. Being chosen is a filled check mark.

**Hidden information:** a `ChoiceView` has fields for the check, its probability with its meaning, costs and risks. Leave
out what the player must not know. Never pass it to be hidden by a style.

```tsx
<ChoiceCard
  choice={{
    id: 'riddle',
    title: 'Answer the riddle',
    description: 'She has heard every answer but one.',
    check: {
      skill: 'Philosophy (Wisdom)',
      difficulty: 14,
      probability: { meaning: 'Success or better', value: '65%' }, // From the rules
    },
  }}
  onChoose={choose}
/>
```

![An encounter, a roll and outcomes](../images/ui-foundation-story.png)

![An inventory with a comparison](../images/ui-foundation-inventory.png)

![Construction, deities and warnings](../images/ui-foundation-settlement.png)

## Showcase

`/ui-foundation` exists in development only. Start `pnpm dev` and open it from the start page. It uses invented values
and no rules, and changes nothing.

| Section     | Shows                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------- |
| Foundations | Type, palette, text colors, controls of the device in use                                      |
| Controls    | States, a list that changes, windows above windows, a pending answer, notifications, long text |
| Party       | Characters, points and status effects, a HUD                                                   |
| Inventory   | Slots, details, comparison                                                                     |
| Story       | An encounter, a roll that can be skipped, outcomes, quests                                     |
| Settlement  | Costs, buildings, recipes, deities, a warning and an error                                     |
| Players     | Seats, a turn of one player, choosing at the same time, votes of one to four                   |
| Settings    | Interface scale, graphics, motion, speed, volume                                               |

To see that only the owner acts: under Players, press A on two controllers, choose "P2" for "Whose turn", begin the turn
and try both. Without controllers, press a seat to give it to the keyboard and mouse.

## Testing

| Test                                            | Covers                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `pnpm --filter @mortal-odyssey/web test`        | Navigation, owners, windows, hints, components, settings, contrast |
| `pnpm --filter @mortal-odyssey/e2e test:e2e:ui` | The showcase in Chromium: controllers, keyboard, votes, four sizes |

- For a component or screen, use `renderGameUi` in `src/test/game-ui.ts`. It gives simulated controllers with seats, and
  `data-at="column row"` replaces the layout that jsdom lacks.
- For a browser, use `e2e/tests/ui/controllers.ts`. The tests need no database. Their pictures of every section are
  in `e2e/test-results/ui`. Look at them.
- Controllers are simulated everywhere. That proves the logic, and nothing about a physical one.

## Known limitations

- Not seen on a television, with a physical controller or on a real GPU. Sizes, durations and tones are provisional.
- Controllers cannot type text. There is no on-screen keyboard.
- The interface scale changes everything. There is no separate size for text.
- The board's animations follow the operating system's reduced motion, not this setting.
- The development pages other than the showcase are not made for controllers.
- The right stick button is full screen, while the design document wants it to center the camera. The Art Direction
  Document lets players rotate the camera, and the controller mapping has no control for it. Both need a decision.
- There is no remapping. Hints would follow it, because they read the bindings.
- Text is in English and written in the components. There is no translation.

## For the next interface agent

**Who owns what:**

| Files                                                        | Changes                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| `game-ui/navigation`, `hints`, `layout`, `controls`, `icons` | Shared. One agent at a time, with tests, in a change of its own |
| `styles/tokens.css`                                          | Shared. Values follow the design document                       |
| `game-ui/character`, `inventory`, `narrative` and so on      | Whoever builds the screens of that area                         |
| `game-ui/index.ts`                                           | Add lines only                                                  |
| A new screen                                                 | Its own folder, `src/features/<area>`                           |
| `App.tsx`                                                    | One line per screen                                             |
| `src/diagnostics/ui-foundation`                              | One section per area. Add new components to it                  |

**How to add:**

- **A screen:** `GameScreen` with an `id`. Relate participants to slots there, and pass view data down.
- **A component:** give it a view type with everything already decided. No imports from `game-core` rules. Export it from
  `index.ts`, show it in the showcase and test it.
- **A control:** `useFocusable`, its `ref` and `props`, a role, a name and the class `focus-frame`.
- **A command:** an action in `input/types.ts` and its bindings, a line in `commands.ts`, and a line in the tables here
  and in INPUT_SYSTEM.md.
- **A color:** a token for its meaning, with a text version for both surfaces if text uses it. Extend the contrast test.

**Do not:** read keys or gamepads, add another focus system, write `z-index`, hex colors or `px` in a component, keep
rules in a component, show meaning with a color alone, or use `components/ui` directly in the game where a component
here exists.
