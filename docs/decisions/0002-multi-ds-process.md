[简体中文](./0002-multi-ds-process.zh-CN.md) | **English**

# ADR-0002: multi-DS as an independent process

Date: 2026-08-18 · Status: Accepted

## Decision

multi-DS (FRC DS protocol heartbeat and enable control) runs as an independent Node process; the UI controls it via localhost WebSocket (:5899).

## Rationale

1. **Safety-domain isolation**: UI crashes/restarts don't touch the heartbeat; conversely, UI disconnect beyond the grace period (default 2 s, calibrated in Phase 0) → everything auto-disables — fallback in both directions;
2. **Generation headroom**: the 2027+ Systemcore DS architecture differs (closed source); the protocol implementation is wholesale replaceable (report §5.4);
3. Immune to UI-framework swaps; can run headless during rehearsal.

## Safety invariants (any multi-ds change must preserve them)

- Process stops = heartbeat stops = every robot disabled. **No "keep enabled gracefully" logic of any kind**;
- estop clears only explicitly; no automatic logic may reset it;
- The grace-period disable duration is tunable but cannot be turned off.
