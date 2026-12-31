# Input system

Turns keyboard, mouse and up to four controllers into device-independent actions for up to four
people at one screen. It lives in `apps/web/src/input`, uses the browser's own APIs, and contains
no gameplay. The backend is not involved.

**Rule:** outside that directory, consume actions. Never read `navigator.getGamepads()`, keys or
button indexes. The controllers page is the one exception, because showing them is its purpose.

![Controllers page with simulated controllers](images/controllers.png)

## Controllers page

`/controllers` checks controllers before playing. Unlike the technical diagnostics page it is part of
production builds. Each player's card draws the device, lights what is pressed and lists what every
control does, with Xbox or PlayStation labels. "Advanced" holds the environment, the event log and
raw input. PlayStation controllers are recognized by name or vendor code, for the labels only.

It is a tool: not the game's player selection, and no precedent for its visual identity.

## Architecture

```mermaid
flowchart LR
  km[Keyboard and mouse] --> ka[adapters/keyboard, mouse]
  gp[Gamepads 1-4] --> ga[adapters/gamepad<br/>dead zones]
  ka --> bindings[bindings.ts<br/>controls to actions]
  ga --> bindings
  bindings --> tracker[action-tracker.ts<br/>pressed, held, released, repeat<br/>one per device]
  tracker --> system[input-system.ts<br/>who owns the device]
  system --> player["player(slot)"]
  system --> application[application]
  system --> events[onAction]
```

| File                    | Responsibility                                                    |
| ----------------------- | ----------------------------------------------------------------- |
| `types.ts`              | Actions, analog inputs, slots, the reading interface              |
| `config.ts`             | Dead zones, press thresholds, repeat timing                       |
| `bindings.ts`           | The only relation between physical controls and actions           |
| `adapters/`             | The only code that touches browser input APIs                     |
| `action-tracker.ts`     | Edges and repeats of one device                                   |
| `player-assignments.ts` | Pure functions over the four slots                                |
| `input-system.ts`       | The loop, connections, joining, events                            |
| `index.ts`              | What the rest of the application may import, and its one instance |

## Consuming input

The application shell runs the system for the whole session (`useInputSystem()`), so screens only read
it, in one of two ways. Neither renders React. If it ever stopped, controllers would be forgotten and
have to join again.

```ts
import { inputSystem } from '../input/index.ts';

// Poll once per frame, for example in useFrame.
const player = inputSystem.player(2);
player.isTriggered('NAVIGATE_DOWN'); // just pressed, or repeating: for menus
player.phase('CONFIRM'); //             'idle' | 'pressed' | 'held' | 'released'
player.value('PRIMARY_ACTION'); //      0 to 1, such as a trigger
player.analog('NAVIGATION'); //         { x, y }, y = up

// Or be told. `event.player` is null for a device without a player.
const stop = inputSystem.onAction(({ player, action, type, value }) => {});
```

- **Player input:** `player(slot)`, or events filtered by `event.player`.
- **Application input:** `application` merges every device, assigned or not. Use it for what anyone
  at the screen may control, such as global menus.
- Readers follow their slot, whichever device it has, so they can be kept.
- Listeners may change assignments. Events are delivered in order and name the player who had the
  device when they happened.
- `pressed` and `released` last one update. When input is interrupted (disconnection, lost focus,
  reassignment) the state becomes `idle` directly, and `released` arrives only as an event.
- Devices and assignments change rarely, so React may observe them: `useInputState(selector)`.

## Devices

| Device             | Notes                                                                      |
| ------------------ | -------------------------------------------------------------------------- |
| Keyboard and mouse | One device, since one person uses both. Keys are positions, not letters    |
| Standard gamepads  | Xbox, PlayStation and others that the browser reports as `standard`        |
| Other gamepads     | Raw input only. Their layout is unknown, so guessing would misfire actions |

Typing in a field, pressing Enter or Space on a focused button or on an element with `data-focus-id`, clicking page controls and browser
shortcuts do not produce actions. Escape also leaves full screen; pages cannot prevent that.

## Actions and default bindings

Provisional defaults, not final gameplay bindings.

| Action                | Gamepad (Xbox / PlayStation) | Keyboard         | Mouse |
| --------------------- | ---------------------------- | ---------------- | ----- |
| `CONFIRM`             | A / Cross                    | Enter            |       |
| `CANCEL`              | B / Circle                   | Escape           |       |
| `NAVIGATE_*`          | D-pad, left stick            | Arrow keys, WASD |       |
| `MENU`                | Menu / Options               | M                |       |
| `PAUSE`               | View / Create                | P                |       |
| `PRIMARY_ACTION`      | X / Square, right trigger    | Space            | Left  |
| `SECONDARY_ACTION`    | Y / Triangle, left trigger   | F                | Right |
| `PREVIOUS_TAB`        | Left bumper                  | Q                |       |
| `NEXT_TAB`            | Right bumper                 | E                |       |
| `TOGGLE_FULLSCREEN`   | Right stick button           | V                |       |
| `CONTEXT_ACTION`      | X / Square                   | X                |       |
| `OPEN_INVENTORY`      | Y / Triangle                 | I                |       |
| `NAVIGATION` (analog) | Left stick                   | Arrow keys, WASD |       |
| `SECONDARY` (analog)  | Right stick                  |                  |       |
| `POINTER`, `SCROLL`   |                              |                  | Yes   |

A control may stand for several actions: X produces `PRIMARY_ACTION` and `CONTEXT_ACTION`, Y produces
`SECONDARY_ACTION` and `OPEN_INVENTORY`. Only the first of each is also on a trigger. A screen listens to one
of them. The game's interface names commands instead: see [UI_FOUNDATION.md](ui-ux/UI_FOUNDATION.md#focus-navigation).

`TOGGLE_FULLSCREEN` is handled by the application shell, for any device, assigned or not. Browsers do
not let a controller enter full screen: see [DISPLAY_SYSTEM.md](DISPLAY_SYSTEM.md#browser-restrictions).

To add an action, add it to `INPUT_ACTIONS`; TypeScript then requires its bindings. `InputSystem`
receives its bindings as a parameter, so per-player or user-defined ones can be added without
touching consumers. There is no remapping interface yet.

## Behaviour

- **Dead zones** are radial for sticks, so directions are preserved, and output starts from zero at
  the edge.
- **Thresholds:** an action starts at 0.6 and ends below 0.45, so a trigger or stick resting near
  the limit does not flicker.
- **Repeat:** only `NAVIGATE_*`, after 400 ms and then every 120 ms. `CONFIRM` never repeats.
- **Short taps** between two frames are kept for the next one (keyboard and mouse). Two taps of one key or
  button between two frames stay two presses, delivered in order over the next frames. Controllers are
  polled, so a tap shorter than one frame can be missed.
- **Lost focus:** everything is released, and nothing is read until the page has focus again. A
  button still held then is ignored until it is let go. Clicking in the developer tools counts as
  losing focus.
- **Another screen:** `interrupt()` releases everything too, so that what was pressed for one screen does
  nothing on the next. The interface's navigation calls it.
- **Full screen:** entering or leaving releases everything once. Slots and the loop are unaffected.

## Local players

Four slots hold at most one device each, in memory only. They are input assignments, not game
entities.

- **Joining:** while enabled, an unassigned device that presses `CONFIRM` gets a slot. That press
  does nothing else. A device that already has a slot never joins another.
- **Reassigning:** `assignDevice` moves a device. If both slots were in use, they swap.
- **Disconnection:** held actions are released and the slot stays reserved.
- **Reconnection:** a controller that comes back is a new device. Neither its index nor its name
  identifies it: indexes are reused, and four equal controllers share a name. Its user presses
  `CONFIRM` to take the first reserved slot. With several reserved slots, or when someone new must
  not take one, choose the slot first with `setJoinTarget`.

The system is told when joining is allowed (`setJoiningEnabled`). It is off by default, so a
controller cannot enter in the middle of something. Returning to a reserved slot needs it too.

## Polling and performance

- The Gamepad API must be polled. One `requestAnimationFrame` loop reads every device, separate from
  React Three Fiber's. `start()` counts its callers, so Strict Mode or several components never
  create a second loop, and the last one to leave removes the loop and every listener.
- Only devices, assignments, focus and joining are in the Zustand store. Nothing is written there per
  frame; a test enforces it.
- Hidden tabs get no animation frames, so input stops there.

## Browser compatibility

Checked on 2026-12-26 in MDN's compatibility data and the browsers' source code. Only Chromium was
run.

| Browser      | Controllers | Vibration (`playEffect`) |
| ------------ | ----------- | ------------------------ |
| Chrome, Edge | Yes         | Yes                      |
| Safari       | Yes         | Yes, macOS only          |
| Firefox      | Yes         | No                       |

The mapping and vibration also depend on the operating system, its driver and the connection (USB or
Bluetooth). The controllers page shows what was detected. Chrome or Edge is recommended.

**Discovery:** to prevent fingerprinting, browsers hide controllers until a button is pressed while
the page is visible and focused.

### Secure contexts

`localhost` and HTTPS are secure contexts. A hostname or IP over plain HTTP is not.

Whether the Gamepad API needs one is inconsistent. The specification does not demand it. Chromium
161 and Chrome 159 were tested and still offer the API over plain HTTP, but count such uses, which
often precedes a restriction. Firefox's release notes for version 91 say that it is required, while
its current source has no such check. So plain HTTP may work, and must not be relied on. The
diagnostics page warns about it and keeps working if it can.

![Warning on an insecure origin](images/controllers-insecure-origin.png)

## Remote access through the homelab

The controllers are connected to the gaming PC, whose browser reads them. The server never sees them.
Either option below gives a secure context. Neither needs a public port, and the project configures
neither by itself.

### Option 1: Tailscale Serve

HTTPS inside your tailnet, with a certificate that browsers trust. It changes the server's Tailscale
configuration, so run it yourself:

1. Allow the name in `.env` on the server and restart `pnpm dev`:

   ```dotenv
   WEB_ALLOWED_HOSTS=homelab.your-tailnet.ts.net
   ```

2. Publish the port to your tailnet. The first time, it asks you to enable HTTPS certificates:

   ```bash
   tailscale serve --bg 5173
   tailscale serve status              # shows the address
   tailscale serve --https=443 off     # undo
   ```

3. Open `https://homelab.your-tailnet.ts.net/controllers` on the gaming PC.

`WEB_HOST=127.0.0.1` is enough then. Machine names with certificates appear in public certificate
logs. Do not use `tailscale funnel`: it publishes the development server to the internet.

### Option 2: SSH tunnel

```bash
ssh -N -L 5173:localhost:5173 <user>@<homelab-hostname>
```

Then open <http://localhost:5173/controllers>. Windows 10 and 11 include `ssh`.

### Not recommended

Self-signed certificates and browser flags that treat an origin as secure must be set up on every
device.

## Testing

Automated tests simulate controllers by replacing `navigator.getGamepads`, so they run on a headless
server. They cover the logic and the page. They cannot show that a physical controller is detected,
mapped or vibrates.

| Test                                     | Covers                                                          |
| ---------------------------------------- | --------------------------------------------------------------- |
| `pnpm --filter @mortal-odyssey/web test` | Every module and the controllers page, in jsdom                 |
| `pnpm test:e2e` (`input.spec.ts`)        | The page in Chromium, simulated controllers, plain HTTP warning |

### Testing physical controllers

The project owner confirmed on 2026-12-26 that physical controllers work on macOS. Models, connection
types and individual steps were not recorded, and Windows is untested.

On the computer with the controllers, open `/controllers` as described above
(locally: <http://localhost:5173/controllers>) in Chrome or Edge:

1. Under "Advanced", "Secure context" says yes and "Gamepad API" says available.
2. Connect four controllers, click the page and press A / Cross on each. They take slots 1 to 4, each
   with mapping "standard".
3. On each one, press every button and move both sticks and triggers. Only that player's panel
   reacts, with the right labels. The right stick button also toggles full screen.
4. Let go of the sticks: they read 0.00. If one does not, compare "Raw input" with the dead zone in
   `config.ts`.
5. Have four people press and move at the same time. Every panel reacts independently.
6. "Test vibration" shakes only that player's controller.
7. Hold a button and unplug the controller, or turn it off. The slot says "Disconnected, slot
   reserved" and no action stays active.
8. Reconnect it and press A / Cross. It gets the same slot back.
9. Disconnect two, choose "Wait for device" on one slot and press A / Cross on either.
10. Hold a button, switch to another window and return. No action stays active.

Repeat with the real connection (USB, Bluetooth or wireless adapter), as it can change the mapping.
On Windows, tools such as Steam Input or DS4Windows can make one controller appear twice; close them
if you see more controllers than you have.

## Future gameplay integration

Nothing here is implemented.

- Game sessions relate slots to participants. The slot itself stays an input concept.
- Input becomes a game command in the client, and the rules in `game-core` receive that command,
  never an action or a device.
- A player selection screen would enable joining and call the same functions as the controllers page.
- Persisting preferences belongs in the browser. Physical controller identifiers are not stored.
