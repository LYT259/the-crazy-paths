[简体中文](./0014-multidevice-media-sim.zh-CN.md) | **English**

# ADR-0014: Multi-device shows, AV cue points, hardware-free simulation (v1.12 user-instruction batch)

Date: 2026-08-26 · Status: Accepted (partially revises ADR-0010's "dual hot standby" exclusion)

## Background

User instruction (2026-08-26), three items: ① multi-device shows — a master plus monitor/e-stop/standby devices; when the master fails, others can continue the show or e-stop; ② audio/video import (MP3 and many formats incl. Apple-native; MP4 and common video) with cue points (pause or act at a given audio time/frame); ③ hardware-free simulation — run a whole simulated show without robots; after importing CAD models, see live whole-robot and mechanism state like AS/SmartDashboard/Elastic.

Item ① conflicts with ADR-0010's explicit "dual hot-standby console" exclusion — this ADR narrows that exclusion per the user's instruction.

## Decision

1. **Multi-device shows (§10.10) — a bounded scheme**:
   - "Single master clock" and the DS single-sender constraint are **unchanged**: only the master owns the show clock and the multi-DS heartbeat;
   - Observer devices = read-only app instances/browser pages on the show LAN (data source = the NT aggregation forwarder, reusing §8.5 path 1); complements the §10.2-5 big-screen view;
   - **E-stop from anywhere**: any connected device's e-stop forwards through the master's control API (sub-second); master lost = watchdog auto-stops everything (a safe state requiring no operator);
   - **Standby lossy takeover**: the standby syncs the project file + segment pointer; after master loss, a human confirms promotion (inherit heartbeat/clock → re-arm → resume); a seconds-scale pause is the honest boundary;
   - **"Zero-downtime seamless hot standby" stays excluded** (ADR-0010's reasoning holds for that shape; §10.5 wording revised);
   - The control API grows from localhost:5899 to LAN listening + device pairing tokens; e-stop has top priority.
2. **AV import and cue points (§10.11)**:
   - Master/slave unchanged: the show clock is master, media follow (resync on drift);
   - The format matrix follows macOS system codecs (Tauri = WKWebView): first-class audio MP3/AAC/M4A/WAV/AIFF/ALAC/FLAC, first-class video MP4 (H.264/H.265)/MOV; OGG/Opus/WebM etc. transcode on import; ProRes/DNxHD via H.264 proxies;
   - **Cue points reuse the §9.2 event-marker system** (same event bus): media mark → show-clock event → three action types (hold pause / mechanism action / segment switch); "at a given frame" = frame number converted to a show-clock time, not per-frame sync;
   - Cue points display in synced replay.
3. **Hardware-free simulation and CAD state visualization (§10.12)**:
   - fake-robot is upgraded to a one-click "simulate show" mode (process-hosted, zero config); whole-show regression testing (§10.6-4) builds on it;
   - CAD semantics = the §8.4 .glb pipeline (isomorphic with AS Custom Assets); adds **sim-side mechanism data generation** (componentPoses mechanism trajectories per event/cue);
   - **Pipeline invariant**: simulation and live share protocol and visualization — what you see is what you get; dashboard duty stays with the §8.4 telemetry panels.

## Consequences

- ADR-0010's "dual hot standby" exclusion narrows to "zero-downtime seamless takeover" (its status line notes this ADR);
- LAN-izing the control API adds attack surface — pairing tokens + read-only/e-stop permission tiers are mandatory, joining the multi-DS safety checklist;
- §10.8-1's runbook gains "standby promotion" and "multi-device e-stop" flows; the preflight gate gains an optional "standby online" green item;
- Media decoding depends on the macOS version — the release checklist gains "test the season's macOS codec matrix"; ffmpeg sidecar packaging compliance (LGPL/GPL) is decided at implementation (system codecs first; ffmpeg only as a transcoding tool);
- Priority: multi-device Phase 4 (monitor/e-stop first), AV Phase 4 (merged with music sync), simulation mode Phase 3 (regression testing already depends on it).
