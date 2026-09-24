[简体中文](./architecture.zh-CN.md) | **English**

# GHPaths — Overall Architecture

Source: *GHPaths Feasibility Study Report* §6 (v1.14). The report argues the case; this file is the repository's **authoritative engineering contract**.

## Component diagram

```
                        ┌─────────────────────────────────────┐
                        │   Show-control computer (one Mac)   │
                        │  ┌───────────────────────────────┐  │
                        │  │  apps/console  console UI     │  │
                        │  │  · Multi-robot path editor    │  │
                        │  │    (canvas / timeline)        │  │
                        │  │  · Live 2D/3D + mech overlay  │  │
                        │  │  · Telemetry charts + tables  │  │
                        │  │    + topic browser            │  │
                        │  │  · Show preflight gate        │  │
                        │  │  · Show-mode lock / rehearsal │  │
                        │  │    speed scaling              │  │
                        │  │  · Record / replay / WPILOG / │  │
                        │  │    CSV / reports              │  │
                        │  │  · Show clock broadcast       │  │
                        │  │    (show-time, rate scaling)  │  │
                        │  │  · ChatGPT-style in-app update │  │
                        │  └────┬──────────────────┬────────┘  │
                        │   packages/nt-link     localhost:5899 │
                        │   (NT4 adapter)        packages/multi-ds
                        │                        (own process)  │
                        └─────────┼──────────────────┼─────────┘
                                  │ NT4(5810)        │ DS protocol (1740/1110/1150)
                          ┌───────┴──────────────────┴───────┐
                          │  Field router/AP (wired to Mac)   │
                          └───┬────┬────┬────┬────┬────┬─────┘
                              R-01 …………………… R-06 (roboRIO, bridged onto the network)
```

During development there is also `sim/fake-robot` (plus `sim/aggregator`, an AS aggregation-forwarder fallback): on 127.0.0.1 it simultaneously plays "NT4 pose source + roboRIO DS endpoint + mechanism telemetry + hardware profile", so day-to-day console / multi-DS development needs no real robots (ADR-0005).

## Modules and contracts

| Module | Location | Responsibilities | External contract |
|---|---|---|---|
| Console UI | `apps/console` | 2D/3D/edit views, telemetry charts + value table + topic browser, record/replay (speed/frame-step/compare/mech curves), WPILOG/CSV/show-report export, **10-language i18n** (zh-CN/zh-TW/zh-HK/en-US/es-MX/fr-CA/tr-TR/pt-BR/he-IL/ja-JP; registry `src/langs.ts`, picker shows each language's own name sorted A→Z by its English name, he-IL mirrors via `dir=rtl` + CSS logical properties — ADR-0008 + ADR-0028). The two Traditional packs are **derived at runtime** from zh-CN per regional glyph standard (`cn→tw` / `cn→hk`) plus a shared + per-region term table (`traditional.ts`); Macau (`zh-MO`) folds into zh-HK instead of getting its own locale, field-map management (built-in seasons + user import), formation template library + smoothing, event markers → mech actions, show preflight + telemetry table, show-mode lock, rehearsal speed scaling / cue notes / one-click return, static obstacles + OBB-SAT collision, plan deviation, crash recovery, ChatGPT-style updates, first-run guide. The in-app AI agent (ADR-0018) is **shipped dark**: `src/aiFeature.ts` hides the sidebar entry, the drawer and the Preferences category, while `AiPanel.tsx`/`aiAssistant.ts` stay implemented and covered by the smoke gate (ADR-0027) | — |
| NT adapter | `packages/nt-link` | Connect the fleet (requirement 4–6; sim topology reserves the 9001–9009 band, `--count/--base-team` adjustable), receive pose/health/mech/componentPoses/hardware/RTT, send commands/clock | `NtLink` interface (the only one the UI knows) |
| Show protocol | `packages/show-protocol` | Topic naming, message types (Pose/Health/Mech/ComponentPoses/Hardware/ShowClock/ShowCommand/LogRecord incl. note rows), clock semantics | Pure types, single source of truth |
| Field model | `packages/field-model` | Stage/footprint/path/fence + FieldMap (WPILib AprilTag conversion) + formation template generation (safe-by-default assertions) + OBB-SAT collision + Catmull-Rom smoothing + static obstacles + annotation layer + robot profiles | Pure types + pure functions |
| multi-DS | `packages/multi-ds` | DS protocol heartbeat, enable/e-stop + **protocol backend abstraction** (DsBackend interface; prepares the trigger-based Systemcore track, §10.14) | Own process + localhost WS control API (:5899) |
| Tauri shell | `apps/console/src-tauri` | Desktop window + sidecar process management + dialog/fs/shell/updater/store plugins | GHPaths.app + DMG + in-app update (ADR-0007) |
| Simulated robot | `sim/fake-robot` | Hardware-free loop (NT4 server + DS endpoint + mech telemetry + battery drain + hardware profile) | CLI |
| AS aggregation forwarder | `sim/aggregator` | Forwards every robot's /ghpaths/ prefixes into a single NT4 server (:15810) — one AdvantageScope instance watches the whole field | CLI |
| Robot code | `robot/` | roboRIO WPILib 2026: permission chain / clock / fence + ShowTrajectory (anchor-exact, limit-clamped trajectories, ADR-0026) + KinematicDrive + HardwareReporter (§10.15 RIO model/image reporting) | NT topics of show-protocol |

> **Regression gate**: `npm run regression` runs the whole suite in one command (typecheck/build/five unit groups/robot gradle/**twenty-four GUI smoke suites, 246 checkpoints**/~5 min (green path; a red suite burns 30 s of timeouts each, so a broken gate reads ~16 min)) — the beta-verification and stable-promotion bar of the two-stage discipline. `npm run release -- <version>` ships a release (signing + latest.json + SHA256SUMS).

## Port map

| Port | Protocol | Purpose |
|---|---|---|
| 5810 (/5811 TLS) | NT4 WebSocket | Pose/commands/clock (real robots) |
| TCP 1740 | FRC DS | roboRIO → DS connection management (tagged data; Phase 0) |
| UDP 1110 | FRC DS | DS → roboRIO control packets (20 ms heartbeat; real robots) |
| UDP 1150 | FRC DS | roboRIO → DS status packets (20 ms; real robots) |
| 5899 | Local | multi-DS control API (UI ↔ multi-DS, localhost only) |
| 15810 | Local | AS aggregation forwarder (NT4; AdvantageScope fallback entry, §8.5 path 1) |

**Sim port conventions** (macOS cannot bind other 127/8 addresses by default, so ports distinguish endpoints; real-robot mode is unaffected): NT4 per robot 15801~15806; robot DS endpoints 15101~15106; logical DS 15001~15006 (send/receive on one socket; status packets return to the control packet's source port — real-robot mode uses a separate 1150 socket, distinguished by `LogicalDsConfig.statusPort`).

FMS-side ports (1160/1750/1121 etc.) are not used by this project; they are recorded in the protocol notes for reference.

## Full NT4 topic set (show-protocol ntTopics)

| Topic | Type | Direction | Contents |
|---|---|---|---|
| `/ghpaths/<N>/pose` | double[] | robot → console | [tShowUs, x, y, heading] (20 Hz) |
| `/ghpaths/<N>/health` | JSON | robot → console | {dsLinked, enabled, estopped, clockLinked, showState, fault} |
| `/ghpaths/<N>/cmd` | JSON | console → robot | arm (may carry path) / start / hold / resume / stop |
| `/ghpaths/clock` | JSON | console → all | {tMonotonicUs, tShowUs, running} (10 Hz; rate scaling applies here) |
| `/ghpaths/<N>/componentPoses` | JSON | robot → console | [{name,x,y,z,qx,qy,qz,qw}] (10 Hz; AS Pose3d convention) |
| `/ghpaths/<N>/telemetry/<ch>` | double | robot → console | Mechanism telemetry channel (turret speed target/actual/voltage, 10 Hz) |
| `/ghpaths/<N>/hardware` | JSON | robot → console | {rioModel, rioImage} (once at startup; §10.15) |

## Show-start data flow

1. **Preflight gate** (§10.7-3): the preflight panel checks each item (link/online/battery/at-start/disk/collisions/recording buffer) — all green before starting a show is advised;
2. **Show-mode lock** (optional, §10.7-1): enter → force 1.0×, hide editing, enlarge e-stop;
3. UI → multi-DS (5899): `enableAll` (DS-protocol enable);
4. UI → each robot `arm` (NT4, may carry editor paths): preload trajectory + at-start check (>0.15 m rejected);
5. UI → NT4: `start(tStartShowUs)` — every robot starts when the show clock reaches the mark; when the show duration is reached the UI auto-holds;
6. Robots continuously publish pose (20 Hz) / mech telemetry (10 Hz) / component poses (10 Hz); the UI overlays them;
7. During the show: hold/resume (clock freeze/resume), N-key cue notes, live plan-deviation display;
8. E-stop: UI → multi-DS `estop` (unicast to all, does not depend on the NT4 link staying alive).

## Safety chain (what happens when something crashes)

- **UI crash** → multi-DS loses its control connection → after a grace period (default 2 s) all robots disabled; crash marker → recovery banner after restart (§10.1-3);
- **multi-DS crash** → heartbeat stops → the robot's NI NetComm watchdog cuts output (hundreds of ms scale; user code cannot bypass it);
- **Robot code crash** → robot-code flag drops, visible on the DS side;
- **Show clock stalls >750 ms** → robots stop automatically (show-time safety chain);
- **Physical e-stop**: independent of all software chains above (report §6.4).

## Startup self-check / preflight gate (implemented)

The preflight panel (§10.7-3) covers these checks (run by clicking "Preflight" before every show):

1. multi-DS connection ✓/✗
2. Robots online N/6
3. Battery voltage (<11.5 V ⚠ / <11.0 V ✗, worst robot highlighted)
4. Robots at start N/6 (≤0.15 m from path start)
5. Free disk space (<5 GB ⚠ / <1 GB ✗)
6. Planned paths + collision warnings (OBB-SAT oriented-bounding-box check)
7. Recording buffer clean (previous take exported or no recording)

Real-robot mode adds: local IP aliases ready, macOS local-network permission — wired in after Phase 0 (§7.3).

## Release & distribution (ADR-0007 v2)

```bash
npm run release -- 0.1.1   # build + sign + latest.json + SHA256SUMS → dist/release/
```

- Three channels: browser dmg / one-line terminal / Homebrew tap (docs/RELEASE.md);
- In-app update (§10.13): silent check at startup → automatic background download → progress badge → idle-only one-click restart (show-safety gate);
- See docs/RELEASE.md + packaging/homebrew/ghpaths.rb for details.

## Key ADR index

| ADR | Topic |
|---|---|
| 0002 | multi-DS as an independent process + localhost control API |
| 0003 | NT access only through nt-link |
| 0004 | 2026 frozen stack |
| 0006 | Visualization & telemetry subsystem |
| 0007 v2 | Free distribution (three channels + in-app update) |
| 0008 | 3-language i18n + field maps |
| 0009 | Feature-parity triage across AdvantageScope / Choreo / PathPlanner (report §九) |
| 0010~0012 | Three batches of show-ops features + admission rules |
| 0013 | External path import (GHPathBlender core integration) |
| 0014 | Multi-device shows / AV cue points / hardware-free simulation |
| 0015 | ChatGPT-style auto-update |
| 0016 | Systemcore trigger-based track + hardware profile |
| 0017 | License — Apache-2.0 for our own code |
| 0018 | Path/robot identity labels, Choreo & PathPlanner export, in-app AI agent, live multi-device sync |
| 0019 | AI harness references (Codex / DSH) — skeleton borrowed, binaries not embedded |
| 0020 | Light/dark dual themes with a three-state setting |
| 0021 | Zero Chrome dependency at runtime |
| 0022 | Dark palette rework — neutral greys |
| 0023 | First-enable safety ladder, diagnostic bundle, segment rerun |
| 0024 | Show-file four elements and the pre-show perimeter check |
| 0025 | Linux distribution — .deb + AppImage, offline-capable packaging chain |
| 0026 | Write our own robot trajectory layer (anchor-trapezoid) — renumbered from a 0009 collision |
| 0027 | AI agent UI shipped dark — one feature flag (`aiFeature.ts`), implementation kept |
| 0028 | Nine-language UI — language registry, English-name sort key, RTL boundary |

> **Numbering notes.** ADR-0009 was issued twice on parallel sessions (feature-parity triage 2026-08-21
> and the robot trajectory layer 2026-08-23); per the ADR discipline the first-merged one keeps the
> number and the later one is now **ADR-0026**. **ADR-0025** and `docs/linux/setup.md` were written on the
> Linux dev machine's `feat/linux-stable-adapt` branch and ported into this repository on 2026-09-18 — they
> exist there in Chinese only, so the English variants are still owed under the repo-wide bilingual pass.
> That branch still carries the pre-renumber duplicate `0009-robot-trajectory-layer`; when the branches next
> merge, keep ADR-0026 here and drop theirs. Next free number: **0029**.
