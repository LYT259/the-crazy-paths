[简体中文](./0005-sim-first.zh-CN.md) | **English**

# ADR-0005: Simulation first (hardware-free dev loop)

Date: 2026-08-18 · Status: Accepted

## Decision

`sim/fake-robot` provides simulated robots ("NT4 publishing + DS endpoint emulation"); day-to-day console / multi-DS development targets sim first; real-hardware verification concentrates at Phase 0/1 milestones.

## Rationale

- Hardware isn't always at hand; the DS endpoint emulation doubles as the protocol implementation's first test fixture (loop verification);
- Same idea as CheesyArena Lite's `-dev` flag (the official community also supports robot-free development).

## Hard constraint

The simulated DS endpoint must implement the same enable semantics as real hardware (**no packets = disabled**), otherwise safety problems stay hidden — this is the point of the ADR, not a cuttable detail.
