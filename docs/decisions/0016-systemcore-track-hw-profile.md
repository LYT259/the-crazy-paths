[简体中文](./0016-systemcore-track-hw-profile.zh-CN.md) | **English**

# ADR-0016: Systemcore trigger-based track + hardware profiles

Date: 2026-08-26 · Status: Accepted

## Background

User instruction (2026-08-26), two items: ① the software must support the Systemcore new control system; ② the UI shows each robot's real hardware (roboRIO 1.0/2.0, which radio).

Engineering facts on ①: multi-DS implements the roboRIO DS protocol (2020~2026 line, frozen 2026, ADR-0004); Systemcore's new DS is closed-source with no public protocol documentation — no engineering promises before protocol facts are obtainable.

## Decision

1. **Systemcore = a trigger-based track (§10.14)**: the goal is recorded, the architecture is prepared, execution waits for a trigger —
   - Architecture prep rides the mainline: a multi-DS **protocol backend abstraction** (the roboRIO-2026 backend is today's implementation; a Systemcore backend mounts later); monitoring rides NT4 and reuses directly if Systemcore keeps NT (likely, to be verified on hardware);
   - Trigger conditions (any one starts the project): purchasing Systemcore robots / official public protocol docs (watch the FirstDriverStation-Public alpha repo) / a reliable open-source DS implementation;
   - Work packages after trigger: settle the protocol via captures (copying the roboRIO multi-DS methodology) → backend implementation → mixed fleets (roboRIO + Systemcore on one field) → extended regression tracks;
   - **ADR-0004 stands**: the roboRIO line stays frozen at 2026; the Systemcore line uses the 2027+ stack; the two coexist.
2. **Hardware profiles (§10.15), three source layers**: the robot auto-reports RIO model/image (NT topic `<robot>/hardware`; device-tree distinguishes 1.0/2.0); the radio model enters the robot profile (typed during the Phase 0 inventory — not reliably probeable robot-side); radio fingerprint probing is a hint only. Display = the robot-profile panel (authoritative) + canvas hover card; preflight gains a "profile matches hardware" yellow check; reported-value changes are logged as health events.
3. Report sync: §5.4, §11 (alternatives table), §12 (risk table) — "re-evaluate Systemcore" wordings update to "trigger-based track recorded".

## Consequences

- The Phase 0 hardware inventory table upgrades to "inventory results are profile data" (imported into robot profiles, live in the software);
- The protocol backend abstraction restructures multi-DS — implementation passes its safety checklist lens (behavior unchanged, structure isolated only);
- The Systemcore track has no fixed schedule — both the requirements table and roadmap note the trigger conditions, preventing it from being read as a delivery promise;
- Mixed fleets are a long-term shape: hardware profiles distinguish hardware lineage from day one, reserving UI semantics for it.
