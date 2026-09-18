[简体中文](./0026-robot-trajectory-layer.zh-CN.md) | **English**

# ADR-0026: Hand-written robot trajectory layer (anchor-exact trapezoid planning), not PathPlannerLib generation

Date: 2026-08-23 · Status: Accepted

> **Numbering note (2026-09-18)**: this ADR originally shipped as ADR-0009 and collided with
> *ADR-0009: Feature-parity triage* (2026-08-21, merged into `beta` first — it keeps 0009).
> Per the ADR numbering discipline in AGENTS.md, the later one is renumbered here to 0026
> (0025 is reserved by the Linux platform branch). Decision content is unchanged; cross-references
> in `docs/architecture.md` were updated in the same commit.

## Background

robot/README Phase 2 originally planned "PathPlannerLib trajectory loading". Investigation (during 2026-08-21 compile verification) found PathPlannerLib 2026.1.2's `generateTrajectory` requires a `RobotConfig` (whole-robot mass, wheel-group geometry, etc.) — filling fake parameters before hardware specs exist is false precision. And show choreography aligns on time anchors (tShowUs): PathPlanner's time parameterization is kinematics-optimized and ignores waypoint anchors.

## Decision

The trajectory layer is hand-written (`robot/.../ShowTrajectory.java`):

- Each segment (waypoint i→i+1) gets independent trapezoidal velocity planning: time budget = anchor delta; with slack, the profile stretches to hit the anchor exactly;
- Unreachable anchor (budget < time-optimal) → take time-optimal and warn (safe slowdown first; lagging the show clock is acceptable);
- Guarantees: |v|≤1.5 m/s, |a|≤1.0 m/s² (hard limits in Constants), anchor-exact arrival when reachable; 10 JUnit cases lock the behavior.

The PathPlannerLib vendordep stays (its .path file loading etc. remain usable); revisit with a measured RobotConfig once real robots arrive (if its generation is adopted then, anchor alignment still needs this project's time-remapping layer — ShowTrajectory's interface is unchanged).

## Consequences

- Trajectory semantics are genuinely testable (unit tests) in the hardware-free era, without fake chassis parameters;
- Multi-robot alignment semantics match sim/field-model (piecewise-linear + anchors);
- Zero end-of-segment velocity (waypoint = pause/action point, show convention) — cross-segment velocity continuity is a real-robot-stage question.
