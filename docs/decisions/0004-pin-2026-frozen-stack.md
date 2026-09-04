[简体中文](./0004-pin-2026-frozen-stack.zh-CN.md) | **English**

# ADR-0004: Pin the 2026 frozen stack

Date: 2026-08-18 · Status: Accepted

## Background

Verified: WPILib **ended roboRIO-side maintenance on 2026-05-02**; from 2027 the new control system is Systemcore (closed-source DS, roboRIO-incompatible). This project never competes, so a frozen stack means the DS protocol and robot software **stop drifting year over year**.

## Decision

- Robot image, WPILib, PathPlannerLib and other vendordeps **all pinned to 2026**;
- Upgrading is a deliberate decision and must come with protocol regression tests (three states: enable / stop-packet disable / estop);
- The multi-DS protocol implementation is settled by 2026 on-hardware captures, not by chasing "new-season protocols".

## Consequences

- multi-DS is done once and serves long-term;
- Buying Systemcore robots later reopens an ADR for migration.
