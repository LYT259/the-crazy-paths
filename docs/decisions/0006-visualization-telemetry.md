[简体中文](./0006-visualization-telemetry.zh-CN.md) | **English**

# ADR-0006: Visualization & telemetry subsystem — build our own, AdvantageScope as fallback

Date: 2026-08-19 · Status: Accepted

## Background

User requirement (confirmed 2026-08-19): see each robot's 2D/3D position and mechanism detail (turret orientation etc.) live in the console, plus telemetry curves (turret voltage, speed); full-show recording and after-the-fact replay. Strategy: dual-track — our own views as primary, with real AdvantageScope one step away when our side has a bug.

Verified downstream facts: AdvantageScope (BSD-3) supports NT4 clients connecting to arbitrary addresses, opens WPILOG directly (multi-file auto time alignment), and has a Custom Assets mechanism (.glb model components ↔ Pose3d arrays driving mechanism animation); a ready TS library reads WPILOG (wpilog-parser) and the write format is public.

## Decision

1. **Telemetry conventions enter show-protocol**: add `componentPoses` (Pose3d[], following AdvantageScope Custom Assets' component convention) and `telemetry/*` numeric topics (turret voltage/speed etc.). One robot-side topic set feeds both GHPaths and AdvantageScope.
2. **The 3D view lives in apps/console** (three.js / react-three-fiber + .glb); model assets are shared with AdvantageScope Custom Assets (CAD→Blender→.glb, low-poly start); 2D stays on the existing canvas.
3. **Dual recording formats**: JSONL is GHPaths-native (landed); add **WPILOG export** (browser stage: a JSONL→WPILOG converter; direct writing once Tauri persists). The writer is ours; no heavy dependency.
4. **Three AdvantageScope fallback paths**: live (a local NT4 aggregation-forwarder server; AS connects to the console to watch all 6 robots in one window, Low Bandwidth mode); offline (an "Open in AdvantageScope" button, file association/drag-drop); single-robot direct connection for debugging.
5. **Depend only on AdvantageScope's public interfaces** (NT4, WPILOG, Custom Assets); never its internals.

## Consequences

- Priority: telemetry charts + WPILOG export (Phase 2 finish candidates) → 3D field monitoring → 3D mechanism poses and the model pipeline (Phase 3);
- 3D models are more art than code; start with placeholder geometry;
- AS upgrades don't affect this system (public interfaces only);
- Risks and mitigations: two new rows in report §10.
