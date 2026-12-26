# 8. Application shell, central display settings and an installable application without a service worker

Status: accepted (2026-12-26)

## Context

The game must feel like a desktop game on a TV, while staying a web application served from a homelab.
Full screen, rendering cost and input have to work the same in every future screen.

## Decision

- One `ApplicationShell` hosts every screen and owns input, full screen, installation and updates. The
  whole document goes full screen.
- `src/display` is the only user of the Fullscreen API and the only definition of the graphics presets.
  What the browser reports and what someone chose are separate; only the latter is saved, in the browser.
- One `SceneCanvas` creates the renderer. Presets limit the total number of rendered pixels, not only the
  pixel ratio, because a 4K TV can report a pixel ratio of 1.
- The application is installable through a static manifest. There is no service worker and no
  `vite-plugin-pwa`.

`vite-plugin-pwa` 2.0.0 is maintained and supports Vite 8. Its main benefit is a Workbox service worker
for offline use, which is out of scope. Chrome 159 was tested and installs without one. The plugin would
add dependencies and a cache that must be kept from serving old versions.

## Consequences

- No cache of our own can serve an outdated version or interfere with REST, Socket.IO or hot reload.
- Production hosts must serve `index.html` with `no-cache`. A running application checks for new versions
  and offers to reload.
- Nothing works offline. If that is ever needed, or large assets need explicit caching, reconsider this
  and start with the plugin.
- Browsers that still demand a service worker for their own installation offer only install from the menu.
