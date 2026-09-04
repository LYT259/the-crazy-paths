[简体中文](./0003-nt-adapter.zh-CN.md) | **English**

# ADR-0003: NT access must go through an adapter layer

Date: 2026-08-18 · Status: Accepted

## Background

Verified 2026-08-18: WPILib has **no official JS/TS NT client** — wpilibsuite/NetworkTablesClients actually contains only a dormant .NET NT3 client. The only usable option today: the community ntcore-ts (`@ntcore-ts/client`, actively maintained, multi-server connections, built-in WPILib geometry structs; but a 1.0 beta with a single maintainer).

## Decision

console / sim always access NT through the `NtLink` interface in `packages/nt-link`; the ntcore-ts dependency may appear only inside nt-link's implementation files. Fallback: the NT4 protocol (WebSocket + JSON control frames + MessagePack data frames, ports 5810/5811) has an official spec — write a thin client ourselves if needed.

## Consequences

- Swapping the implementation or forking requires zero UI changes;
- Pose-specific optimizations (update-interval compression, flush policy, batch subscriptions) can live in the adapter without polluting the UI.
