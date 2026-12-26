# 2. Web-first rendering with React Three Fiber

Status: accepted (2026-12-26)

## Context

The game needs low-poly 3D and must be reachable from several devices. The development server has no
GPU or desktop.

## Decision

Render in the browser with Three.js through React Three Fiber, using WebGL 2.

## Consequences

- Nothing to install for players, and the interface and the scene share React and Zustand.
- Performance depends on the player's device, and React must not render per frame.
- Browsers without WebGL 2 get an explanation instead of a scene.
- WebGPU can be evaluated later. Nothing requires it.
