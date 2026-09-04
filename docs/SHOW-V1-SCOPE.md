[简体中文](./SHOW-V1-SCOPE.zh-CN.md) | **English**

# Show Edition 1.0 scope cut (§10.8-3)

> Carve out, from the 25+ implemented features, the subset the first show actually needs. Frozen — the critical path must not be diluted by the feature list.
> Finalized 2026-08-26; revised after the premiere retrospective.

## In Show Edition 1.0 (= what the operator can use at the first show)

| Feature | Scenario |
|---|---|
| 2D full-field canvas + trails | Main view throughout the show |
| Start / hold / resume / end show | Core show control |
| Per-robot / all enable / disable / e-stop | Safety control |
| Rehearsal speed scaling 0.25~1.0× | Rehearsal |
| Show-mode lock | Misclick protection for the real show |
| Preflight gate (preflight panel) | Pre-show checks |
| Deploy rehearsal (one-click real run from the editor) | Rehearsal |
| Simulation preview (in-editor animation) | Choreography |
| Formation template library + path smoothing + event markers | Choreography |
| Waypoint events (turret turns) | Mechanism actions |
| Unified timeline (six robots on one screen) | Rehearsal/choreography |
| Undo/redo | Choreography |
| Show bundle (save/load) | Rehearsal continuity |
| Recording + JSONL/WPILOG/CSV/show-report export | Retrospective |
| Replay (speed/frame-step/compare) | Retrospective |
| 3D field monitoring + camera presets + turret follow | Monitoring |
| One-click return | Before/after the show |
| Rehearsal cue notes | Rehearsal |
| Static obstacles + collision detection | Safety |
| Battery monitoring (preflight + curve + value table) | Safety |

## Not in Show Edition 1.0 (implemented but the premiere doesn't depend on it)

- Language switching (the premiere operator is fixed on Chinese; the trilingual machinery exists but stays off)
- Field-map import (premiere uses the default stage or the built-in FRC field)
- AS aggregation forwarder / open-in-AS (fallback; optional on the setup checklist)
- In-app update (remote upgrades after the premiere)
- First-run wizard (skipped once installed)

## Explicitly excluded from Show Edition 1.0 (unimplemented / Phase 4+)

- AV cue points, video-synced replay (no media needs at the premiere)
- Multi-device shows / standby takeover (a single operator suffices)
- Robot profiles (uniform parameters in the sim stage)
- Generic NT topic browser, live parameter write-back (AS fallback for debugging)
- Robot-side log download, link-quality panel (start after the premiere as needed)

## Acceptance criteria

"Show Edition 1.0" = every failure decision tree in Runbook §5 is executable + preflight all green + one full show with zero interruptions.
