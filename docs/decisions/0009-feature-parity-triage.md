[简体中文](./0009-feature-parity-triage.zh-CN.md) | **English**

# ADR-0009: Feature-parity triage across the three tools — include by "useful for shows", not wholesale copying

Date: 2026-08-21 · Status: Accepted

## Background

User requirement (2026-08-21): GHPaths should "integrate all features of AdvantageScope, Choreo, and PathPlanner". The agreed reading is **triage by need**: everything useful is in, everything not is excluded with stated reasons. Earlier plan versions (v1.0~v1.6) never positioned GHPaths as a superset of the three; this requirement enters the record with this ADR.

## Decision

1. The three triage matrices in report §9 (PP / Choreo / AS) are the **single source of truth** for "build a feature or not"; future requirement changes update §9, not a new ledger.
2. **10 items in** (mapped to the roadmap): path event markers (PP, Phase 3), live hot-reload (PP, Phase 4), generic NT topic browser + plotting (AS, Phase 3), value table (AS, Phase 3), live parameter write-back (AS, Phase 3), console log (AS, Phase 3~4, data source to be verified), video-synced replay (AS, Phase 4), planned-vs-actual deviation rendering (PP Telemetry, Phase 3), swerve module view (AS, Phase 3 optional), CSV export (AS, Phase 3); plus: static obstacles (Choreo) folded into collision checking as a planning-time shape, differential drive as annotation-level support (follower side is PPLib-native).
3. **Exclusions with reasons** (the table is authoritative): competition-only (auto routines, dynamic target tracking — the show timeline already covers it / no equivalent), vendor-platform-specific (Phoenix diagnostics, FTC/RLOG, URCL — via the AS fallback), useless for shows (Joysticks — fully automated, no gamepads; XR; Points/Metadata), wrong ownership (PP module-config GUI — robot-side engineering), determinism principle (runtime autonomous obstacle avoidance — shows don't make autonomous decisions).
4. **Optional enhancements that don't block the mainline**: time-optimal optimizer integration (Choreo/trajoptlib), 2D mechanism schematics, self-built multi-log comparison.

## Consequences

- Phase 3/4 scope grows markedly (Phase 3 +6, Phase 4 +4) — order-of-magnitude schedule unchanged, but the Phase 3 "multi-robot path editor" core stays top priority; triage additions queue behind it;
- Exclusions are not permanent promises: if GHPaths is ever used for competition, auto routines and target tracking reopen (a new ADR then supersedes the relevant entries);
- The acceptance criterion for "all features" = the §9 matrices, preventing open-ended scope creep.
