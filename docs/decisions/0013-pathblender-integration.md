[简体中文](./0013-pathblender-integration.zh-CN.md) | **English**

# ADR-0013: External auto-path import & interference checking — one-way integration via the GHPathBlender core package

Date: 2026-08-26 · Status: Accepted

## Background

User instruction (2026-08-26): integrate the capabilities of the sister project GHPathBlender (a multi-source auto-path fusion viewer: imports Choreo/PathPlanner auto-path files and checks mutual interference across teams' paths) into GHPaths. The PathBlender report (v1.1) §4 finalized the two projects as independent (different audiences/forms/essences); §4.3 fixes the one integration direction: GHPaths references its core package; the reverse is forbidden. PathBlender is MIT, and its core layer was designed from day one as an independently publishable pure-function library (parse → unified model → fusion/collision).

## Decision

1. **The capability enters the record as report §10.9 (v1.11)**, sourced to the user instruction of 2026-08-26 (admission-rule answer: joint shows/demos want autos; choreographers reuse PP/Choreo drafts).
2. **Tiered adoption** (by PathBlender format difficulty): `.traj` (Choreo) and `.ghostauto` (103 fork) carry sampled states — pure parsing replays them; wire in when core ships. PP-native `.path`/`.auto` need trajectory-generation porting (the ecosystem's only hard nut) — follow PathBlender's porting progress, **no parallel project here**; red/blue alliance normalization is only needed for FRC season fields.
3. **Our own collision checking is upgraded to the OBB-SAT spec** (bumper-rectangle oriented bounding boxes + 0.02~0.05 s sampling, adopting PathBlender §6.2's design, better than bounding circles); "guest paths" join the check as participants; includes a minimum-separation report and a start-delay what-if.
4. **Dependency discipline**: reference its core package only via npm (no code copied into this repo, no reverse dependency); this feature **does not block the mainline** — Phase 3's own 6-robot checking lands first; external import is an increment that arrives when core ships.
5. Format facts defer to real sample files (shared discipline across both projects: sample regression sets, parsing tolerance, version detection).

## Consequences

- GHPaths Phase 3's "collision warning" goes from vague promise to a concrete algorithm spec (OBB-SAT / sampling step / bumper geometry) — even if PathBlender slips, our own part ships as planned;
- A one-way delivery dependency on PathBlender (core's release cadence gates the external-import launch);
- The two projects' sample regression sets (.traj/.ghostauto/.path real samples) can be shared; Phase 0 discipline is identical;
- v1.10's closing statement is intact: this entered via the user-instruction channel with a source date.
