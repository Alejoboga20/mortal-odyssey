# 16. One focus system and one set of tokens for the interface

Status: proposed (2026-12-31)

## Context

The [UI/UX Design Document](../ui-ux/UI_UX_DESIGN_DOCUMENT.md) asks for an interface that controllers operate completely,
that up to four people at one screen share, and that several agents will build in parallel. Browsers have one focus, no
directions and no idea of players. The input system already turns devices into actions per player.

## Decision

- The focus is state of our own, in one navigation system on top of the input system. The browser's focus follows it.
- Elements report themselves, and their positions on the screen decide where a direction goes. Regions keep groups
  together, and an element can name a neighbor.
- A scope has an owner, given by the game's state. A scope may have one focus, or one per player.
- A change of scope interrupts all input until it is let go, so that a press never reaches two screens. For that, the
  input system has `interrupt()`.
- Enter and Space on an element stay the browser's click. Controllers use the action. So each press has one way in.
- Commands of the interface are a layer above the actions. New actions were added for X and Y, and no existing binding
  changed.
- Tokens are CSS variables of Tailwind in one file. Text colors depend on the surface.
- The fonts are files of the application, not a package or a service.

Rejected: a library for spatial navigation, because they know neither players nor owners; the browser's focus alone,
because it cannot be in four places; an explicit map of neighbors for each screen, because lists change; and a theme in
TypeScript, because styles would need React to change.

## Consequences

- Screens get controllers, keyboard, mouse and owners by using the components.
- An element outside the navigation can only be reached with a mouse. Every new control must use `useFocusable`.
- The owner of a scope is not a permission. The rules check every command again.
- Positions are measured on a press. That is cheap for some hundred elements, and not made for thousands.
