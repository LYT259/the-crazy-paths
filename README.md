[简体中文](./README.zh-CN.md) | **English**

# GHPaths

**A show-control console for FRC multi-robot performances** — one Mac monitors, choreographs, and drives up to 9 roboRIO robots: a single shared show clock drives fully autonomous routines, with live poses and planned paths overlaid on the field.

> Status: **v0.2.2 (Phase 0.5)**. The simulator pipeline is fully playable end-to-end; the real-robot pipeline (NT telemetry / DS control) is verified up to read-only telemetry, with enable control opening up gradually during bench testing. macOS first (universal builds — Apple Silicon & Intel); Windows/Linux platform work is in progress.

## Features

- **Show-clock driven**: the whole fleet follows one show clock (rate scaling, hold/resume, per-segment replay) — robots obey show time, never local time
- **2D/3D dual views**: 3D stage by default + 2D field view (grid switchable between meters/feet/inches instantly; built-in empty FRC field; import real season field images and AprilTag layouts)
- **Path editor**: formation templates (wave / line / circle / vee / fan), waypoint/heading/time editing, live 1.05 m minimum-separation and geofence validation, one-click smoothing, export to Choreo / PathPlanner / GhostAuto
- **Fleet management**: any team numbers (sim and real robots mixed), per-robot enable / e-stop / clear, battery & link status
- **Show safety**: spacebar global e-stop (system-wide, works even when unfocused), dry-test lock (locks every enable path during bench work), **first-enable safety ladder** (P1 5% → P2 25% → P3 100% progressive unlock with an unlock ceremony), multi-DS watchdog, three-layer motion gating (no motor objects in code + FPGA hard gate + DS permission chain)
- **Preflight panel**: itemized readiness checks before a show (online / at-start / battery / disk / collisions / recording)
- **Record & replay**: full-show recording, frame-by-frame replay, two-take comparison, export to JSONL / CSV / WPILOG / show report
- **AI agent** *(currently shipped dark — see ADR-0027)*: built-in assistant (bring your own key; OpenAI / Claude / DeepSeek / Zhipu / Kimi), multi-session threads, four permission tiers (Read only / Auto / YOLO / Full access) operating the app through a controlled tool layer — e-stop/enable/show-start are hard-coded out of reach for every tier. The UI entry points are hidden by `apps/console/src/aiFeature.ts`; the implementation stays in the tree and under the smoke gate, and flipping one constant brings it back
- **Light/dark themes** (follow system), **ten-language UI** (简体中文 · 繁體中文（台灣）· 繁體中文（香港）· English · Español · Français · Türkçe · Português · עברית · 日本語, auto-detected and switchable in Settings; the two Traditional variants follow their own regional glyph and term standards, and Macau resolves to the Hong Kong one), in-app auto-update

## Install (macOS · universal)

Two release channels: **Stable** (this page — the `latest` release) and **Beta** (rolling pre-release builds under the evergreen [`beta` tag](https://github.com/LYT259/ghpaths/releases/tag/beta); switchable in Settings → App update, applies on next launch).

1. Download the `.dmg` from [Releases](https://github.com/LYT259/ghpaths/releases/latest) and drag GHPaths into **Applications**
2. First launch: right-click → Open → Open again (unsigned-app path, needed once)
3. On first connect to the simulator/robots, macOS will ask for **Local Network** permission — allow it

Requirements: macOS 13+ (Apple Silicon and Intel; releases are universal builds). Windows/Linux are on the roadmap. After installing, the app keeps itself up to date silently (Settings → App update shows channel and status).

**Uninstall**: drag GHPaths from Applications to the Trash — no system extensions, no daemons. Preferences (language/theme/fleet…) live in `~/Library/Application Support/org.gh-frc.ghpaths/` and can be deleted too.

## Quick start (built-in simulator, zero hardware)

```bash
npm install          # Node ≥ 23.6
npm run sim          # simulated robots (6)
npm run ds           # multi-DS process (enable/e-stop watchdog)
npm run dev          # console UI (browser)
```

Or use the packaged app: open the **Robots** page from the top nav to connect the simulator fleet with one click, build a formation in **Edit**, then hit **Start Show** on the **Perform** page.

## Safety design

- Robot code gates everything on `DriverStation.isEnabled()`; the NT connection is strictly read-only
- **Spacebar = global e-stop** (every robot DS e-stop immediately; per-robot "clear e-stop" to recover)
- **Dry-test lock** (toggle in Settings): locks Start Show / deploy rehearsal / one-click return / per-robot enable during bench wiring — e-stop always available
- If the multi-DS process dies, the whole fleet fails safe automatically (no "keep enabled gracefully" path exists)

## Repository layout

| Path | Contents |
|---|---|
| `apps/console` | Console (React + Tauri shell, 2D/3D/edit/robots/replay) |
| `packages/show-protocol` | Show protocol: NT topics, message types, clock semantics (single source of truth) |
| `packages/field-model` | World coordinates plus field/formation/safety-separation models |
| `packages/nt-link` | NT4 client (the only NT channel) |
| `packages/multi-ds` | Standalone multi-DS process and its 5899 control API |
| `sim/fake-robot` | Simulated robots |
| `robot/ghpaths-robot` | Robot-side code (show-clock trajectory following) |
| `docs/` | Architecture, ADRs, DS protocol (2026 verified edition) |

Development: `npm run typecheck` (workspace-wide) · `npm run regression` (24 GUI smoke suites + 5 unit groups + robot gradle) · `npm run release -- <version>` (release packaging).

## License

[Apache-2.0](LICENSE); third-party notices in [NOTICE.md](NOTICE.md). Robot-side code depends on WPILib (BSD-3).
