# 6. Headless remote development

Status: accepted (2026-12-26)

## Context

Development may happen on a headless Ubuntu mini PC, used from a MacBook over SSH and Tailscale.

## Decision

Applications run directly with pnpm; only PostgreSQL runs in a container. The browser talks only to
Vite, which proxies REST and WebSocket traffic. The backend and the database listen on loopback.
Vite's host validation stays on, with an explicit list of hostnames.

## Consequences

- The same setup works locally, through Tailscale and through SSH forwarding, with one exposed port.
- Hostnames must be added to `WEB_ALLOWED_HOSTS`.
- Plain HTTP on a hostname is not a secure context, so some browser APIs are unavailable.
- Real GPU rendering can only be verified from a client device. Automated tests render on the CPU.
