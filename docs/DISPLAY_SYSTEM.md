# Application shell and display system

What makes the web application feel like a desktop game: one shell around every screen, full screen,
installation, and rendering that fits the device. Everything runs in the browser. The backend is not
involved, and there is no gameplay here.

**Rule:** outside `apps/web/src/display`, never call the Fullscreen API. Outside
`scenes/SceneCanvas.tsx`, never create a `<Canvas>` or choose a pixel ratio.

![Display diagnostics over the diagnostic scene](images/display-diagnostics.png)

## Application shell

```mermaid
flowchart TD
  shell["ApplicationShell<br/>input loop, display tracking, installation and updates"]
  shell --> surface["Surface layer<br/>RenderingSurface > scene > SceneCanvas"]
  shell --> ui["Interface layer<br/>the current page"]
  shell --> overlay["ApplicationOverlay<br/>full-screen button, notices"]
```

`App` chooses the page and its optional surface; `ApplicationShell` stays mounted. Changing pages with
`PageLink` or `navigate` keeps full screen and the players' controllers. Loading a page anew loses both.

| File                               | Responsibility                                                     |
| ---------------------------------- | ------------------------------------------------------------------ |
| `app/shell/ApplicationShell.tsx`   | Layers, error boundary, everything that runs for the whole session |
| `app/shell/ApplicationOverlay.tsx` | Full-screen button, full-screen and update notices                 |
| `app/shell/RenderingSurface.tsx`   | Loads a scene, or explains why it cannot be rendered               |
| `scenes/SceneCanvas.tsx`           | The only `<Canvas>`: applies graphics settings, reports the result |
| `display/display-system.ts`        | Full screen and what the browser reports. Runtime state only       |
| `display/preferences.ts`           | What someone chose. Persisted                                      |
| `display/graphics.ts`              | What each quality means, and the resolution that results           |
| `pwa/index.ts`                     | Installation offer and new versions                                |
| `hooks/use-display.ts`             | `useDisplayState`, `useGraphicsSettings`                           |

To add a scene, render `SceneCanvas` in a lazily loaded component and pass it to the shell inside a
`RenderingSurface`. Follow the settings in the lights:

```tsx
const { shadowsEnabled, shadowMapSize } = useGraphicsSettings();
<directionalLight
  key={shadowMapSize} // an existing shadow map cannot change its size
  castShadow={shadowsEnabled}
  shadow-mapSize={[shadowMapSize, shadowMapSize]}
/>;
```

## Full screen

`displaySystem.enterFullscreen()`, `exitFullscreen()` and `toggleFullscreen()`. They make the whole
document full screen, so interface, notices and diagnostics stay visible. `fullscreen` in the state
always comes from the browser:

| Value         | Meaning                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `off`         |                                                                               |
| `application` | Entered by the page. Escape, the button and the action end it                 |
| `browser`     | Entered with the browser's command, such as F11. Only that command can end it |

Anyone can use the button in the corner, **V** on the keyboard, or the right stick button (RS / R3) on
a controller. The last two are the semantic action `TOGGLE_FULLSCREEN`, with provisional bindings.

### Browser restrictions

- **User activation:** browsers accept a request only within a few seconds of a click or key press. A
  controller button does not count, and neither does Escape. A controller can therefore always leave
  full screen, but entering shows a notice whose button needs one click. The notice also closes with
  `CANCEL`.
- **Escape** always leaves full screen, and pages cannot prevent it. The browser may or may not also
  report the key, which is bound to `CANCEL`. The Keyboard Lock API could hand Escape to the game; it
  is experimental and not used.
- Full screen never starts by itself, also not after a reload. That is why there is no "start in full
  screen" preference: no browser would honor it.
- When a request fails, a notice says why. Requests are never repeated automatically.

### Effect on input

Input keeps running in its one loop. When full screen starts or ends, every action is released, because
the browser may swallow a key release. A button still held is ignored until it is let go. Slots and
bindings do not change.

![Notice after a controller asks for full screen](images/fullscreen-notice.png)

## Window

`windowKind` says whether the page runs in a `browser` tab or a `standalone` window. It is independent
of full screen. While full screen hides the window's own display mode, the last known value stays; if
nothing was known, it is `unknown`. It does not say whether the application is installed: an installed
application can also be open in a tab, and browsers do not reveal it.

## Graphics

| Quality            | Pixel ratio, at most | Rendered pixels, at most | Shadows | Shadow map |
| ------------------ | -------------------- | ------------------------ | ------- | ---------- |
| `low`              | 1                    | 1920 × 1080              | Off     |            |
| `medium` (default) | 1.5                  | 2560 × 1440              | On      | 1024       |
| `high`             | 2                    | 3840 × 2160              | On      | 2048       |

The rendering resolution is the viewport times the smallest of the screen's pixel ratio, the preset's
pixel ratio and what fits its pixel limit, times the render scale (100%, 75% or 50% per axis). The
canvas always covers its container; the browser scales the picture up. Examples at 100%:

| Screen                          | `low`       | `medium`    | `high`      |
| ------------------------------- | ----------- | ----------- | ----------- |
| 1920 × 1080                     | 1920 × 1080 | 1920 × 1080 | 1920 × 1080 |
| 4K TV, system scaling 100%      | 1920 × 1080 | 2560 × 1440 | 3840 × 2160 |
| 4K TV, system scaling 200%      | 1920 × 1080 | 2560 × 1440 | 3840 × 2160 |
| MacBook, 1728 × 1117 at ratio 2 | 1728 × 1117 | 2388 × 1543 | 3456 × 2234 |

- The physical resolution of the monitor is up to the operating system. Pages cannot change it.
- Settings change the running renderer. The canvas is not created again.
- Antialiasing is always on, because changing it needs a new canvas.
- `DisplayState.renderResolution` holds the measured size of the canvas, not a calculation.

## Interface size

Everything is sized in `rem`, so the root font size in `styles/globals.css` scales the interface. Up to
a viewport of 1920 × 1080 it is the browser's default. Beyond that it grows with the viewport: twice as
large at 3840 × 2160. The preference "Interface scale" multiplies it, for a 1080p TV seen from a couch.
Use `rem`-based classes; fixed pixel sizes do not scale.

## Preferences

Quality, render scale and interface scale are kept in `localStorage` under `mortal-odyssey.display`,
for this browser and origin only: `localhost`, a hostname and an IP each have their own. Every field is
validated when loading and an invalid one gets its default. Blocked or full storage only means that
preferences last until the page closes. Nothing is sent to the server.

Motion, animation speed and volume are kept the same way, under `mortal-odyssey.presentation`: see
[UI_FOUNDATION.md](ui-ux/UI_FOUNDATION.md#presentation-settings).

The diagnostics page can change and reset the display preferences. A settings menu for players does not exist yet.

## Installation (PWA)

`public/manifest.webmanifest` makes the application installable with `standalone` display. The icons in
`public/icons` are technical placeholders, not branding.

Installing needs HTTPS or `localhost`. From the homelab, use Tailscale Serve or the SSH tunnel:
[INPUT_SYSTEM.md](INPUT_SYSTEM.md#remote-access-through-the-homelab). An installed application belongs
to its exact origin, port included, and works only while that address is reachable. With the SSH tunnel,
the tunnel must be open.

- **Chrome:** the install icon in the address bar, or menu > Cast, save and share > Install page as app.
- **Edge:** the icon in the address bar, or menu > More tools > Apps > Install this site as an app.
- **Safari on macOS 14 or later:** File > Add to Dock.
- "Install application" on the diagnostics page works once the browser offers it. Chrome waits until
  the page was clicked and viewed for 30 seconds, and offers nothing if it is already installed.

To uninstall, open the application and use its window menu, or `chrome://apps` / `edge://apps`.

### No service worker

Current browsers do not need one to install, and one would add risk: stale versions, interference with
hot reload, `/api` and Socket.IO, and caching of large assets. So nothing works offline, and the
browser's own "offline" page appears then. See
[ADR 8](adr/0008-application-shell-and-pwa.md).

### Caching and updates

- Only the browser's HTTP cache is used. Files in `assets/` have a hash in their name and never change.
- **Requirement for any production host:** serve `index.html` with `Cache-Control: no-cache`, for every
  page address. `vite preview` does. Files in `assets/` may be cached forever.
- Production builds compare their files with the server's `index.html` every 10 minutes, whenever the
  window becomes visible, and when loading a part of the application fails. If they differ, a notice
  offers to reload. It never reloads by itself, which could interrupt a game.
- In development, Vite's hot reload does this.

### Clearing stale state

This application registers no service worker. Another project once served from the same origin, such as
`localhost:5173`, may have left one that answers instead of Vite. The diagnostics page then says
"unexpected registration". In the developer tools, open Application > Service workers > Unregister, then
Application > Storage > Clear site data. That also deletes the display preferences.

## Browser compatibility

Checked on 2026-12-26. Chrome 159 on macOS and headless Chromium 161 were run. The rest comes from
vendor documentation and MDN.

|                                | Chrome, Edge                                                 | Safari on macOS | Firefox |
| ------------------------------ | ------------------------------------------------------------ | --------------- | ------- |
| Full screen                    | Yes                                                          | Yes             | Yes     |
| Installation from the manifest | Yes                                                          | Add to Dock     | No      |
| "Install application" button   | Yes                                                          | No              | No      |
| Controllers                    | See [INPUT_SYSTEM.md](INPUT_SYSTEM.md#browser-compatibility) |                 |         |

| Over plain HTTP from another device  |                                                 |
| ------------------------------------ | ----------------------------------------------- |
| Page, 3D, preferences, REST, sockets | Work                                            |
| Full screen                          | No secure context required by the documentation |
| Installation                         | Not offered                                     |
| Controllers                          | Not dependable                                  |

Chrome 159 without a service worker reported no installability errors and fired
`beforeinstallprompt`. Chrome's older announcement still says that this event needs one.

## Testing

| Test                                     | Kind          | Covers                                                                |
| ---------------------------------------- | ------------- | --------------------------------------------------------------------- |
| `pnpm --filter @mortal-odyssey/web test` | Mocked APIs   | Full screen, preferences, presets, updates, shell, manifest and icons |
| `pnpm test:e2e` (`display.spec.ts`)      | Real Chromium | Full-screen state, persistence, layout at common sizes, manifest      |
| `pnpm test:e2e:graphics`                 | Real Chromium | Canvas resolution per preset, shadows, on the CPU                     |

Headless browsers have no screen to fill and cannot install applications.

## Manual verification

The project owner tried this version locally on macOS on 2026-12-26 and reported that it works. Individual
steps were not recorded. Windows, a TV and access through the homelab are untested.

### macOS

Run `pnpm db:up` and `pnpm dev`, and open <http://localhost:5173> in Chrome.

1. Click the button in the corner. Tabs and address bar disappear, and "Fullscreen" says `application`.
2. Press Escape. It says `off`, and nothing else on the page changed.
3. Resize the window. The scene fills it without distortion, and "Rendering resolution" follows.
4. Set the quality to `low`: the shadow disappears. Set it to `high`: it returns, with sharper edges.
5. Reload. The quality is still `high`. "Reset display preferences" restores `medium`.
6. Open "Controllers", connect a controller and press A / Cross to join. Enter and leave full screen: the
   player keeps the slot, and no action stays lit.
7. Press the right stick. A notice asks for a click; "Go fullscreen" enters. Press it again to leave.
8. Install the application as described above and open it from Launchpad or Spotlight. "Window" says
   `standalone`. Repeat steps 1 and 2 there.

### Windows gaming PC on a TV

Prepare one of the secure ways to
[reach the homelab](INPUT_SYSTEM.md#remote-access-through-the-homelab), and open that address in Chrome
or Edge.

1. Enter full screen. The picture covers the whole TV. If edges are cut off, turn off the TV's overscan.
2. Compare "Viewport" times "Device pixel ratio" with the TV's resolution in the Windows display settings.
3. Try each quality and compare "Rendering resolution" with the table above. Text should be legible from
   the couch; otherwise raise "Interface scale".
4. Join with up to four controllers, enter and leave full screen, and check that every player keeps their
   slot.
5. Install the application, open it from the desktop or Start menu shortcut, and enter full screen.
6. Press F11 instead. "Fullscreen" says `browser`, and the button explains how to leave.
7. Move the window to a monitor with a different scaling. "Device pixel ratio" follows.

## Known limitations

- A controller cannot enter full screen by itself.
- The right stick button can be pressed by accident. Its binding is one line in `input/bindings.ts`.
- Reloading or installing an update leaves full screen, and controllers must join again.
- The development pages cannot be operated with a controller, apart from `/ui-foundation`, whose components
  the screens of the game will use.
- Nothing works offline.
