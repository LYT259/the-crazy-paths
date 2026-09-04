[简体中文](./0018-path-identity-export-ai-sync.zh-CN.md) | **English**

# ADR-0018: Path/robot identity nameplates, path export, in-app AI assistant, multi-device live sync

Date: 2026-08-26 · Status: Accepted (narrows ADR-0010's "real-time collaborative editing" exclusion)

## Background

User instruction (2026-08-26), four items: ① when viewing paths, tell robots apart clearly — a "check + name" above each; ② edit paths on the canvas without conflicts + export to Choreo/PathPlanner formats; ③ configure an AI with your own API key to operate the software directly (edit paths, export, etc.); ④ real-time path-edit sync across devices (instant, no restart). Item ④ conflicts with ADR-0010's "real-time collaborative editing" exclusion; per the v1.12 hot-standby precedent, the exclusion is narrowed.

## Decision

1. **Path & robot identity (§10.16)**: each robot gets a "✓ + name" nameplate (✓ doubles as online state: green = both links / gray = offline); names come from robot profiles; layer colors run through every view and device; hover linkage + legend click-select. → Nameplates land at Phase 2 finish.
2. **Path editing & export (§10.17)**: editing = §4.1 editor + §10.9 collision checking combined (no duplicate project); export adds `.traj` (sampled serialization, easy) / `.path` (waypoints only, medium-easy — the import-side trajectory-generation hard nut doesn't apply to export) / `.ghostauto`; **semantic downgrade is explicit** (show clock/hold/events don't migrate); writers are contributed back to GHPathBlender core. Use case: joint shows hand paths to guest teams (guests don't install GHPaths).
3. **In-app AI assistant (§10.18)**: API key in Preferences (local storage) + OpenAI-compatible endpoints (covers GLM/DeepSeek/Kimi/Ollama); the AI operates via a **tool-command layer** (same pipeline as the UI: same validation, same undo stack); **safety red lines hard-coded** — safety-chain operations (arm/start/stop/e-stop/enable/mode switch) are not in the AI command set; no edits in armed/running/held; AI editing disabled under the mode lock; everything logged and undoable.
4. **Multi-device live sync (§10.19)**: **centralized edit bus** — the master is the sole authority; edit ops go to the master, serialize, then broadcast as deltas over WS (acceptance <200 ms); the project file upgrades to "master living document + version snapshots"; edit rights granted by master token; **no** leaderless P2P / offline merge / CRDT; ADR-0010's exclusion narrows to "leaderless/offline-merge shapes" (status line noted).

## Consequences

- §10.3-6 project file, §10.10 pairing tokens, and §8.5 forwarding are reused in three places — a consistency dividend of the multi-device architecture;
- The AI assistant's command layer is the first programmatic consumer of the editor command pipeline, pushing it toward an API (good for regression tests);
- The export semantic-downgrade list goes into the export dialog and the runbook;
- Exclusions have now been narrowed twice by user instruction (hot standby v1.12, collaboration v1.16) — "explicitly out" should be phrased as shape-level, not capability-level, exclusions; note in the ADR template.
