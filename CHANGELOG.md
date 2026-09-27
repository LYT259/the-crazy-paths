[简体中文](./CHANGELOG.zh-CN.md) | **English**

# Changelog

User-facing version history. Format: one `## <version> (date)` section per release; the release script takes the newest section as the in-app update note.

## 0.2.3-pre.1 (2026-09-27 — beta channel)

- Maintenance build of 0.2.2 for the beta channel (update-pipeline fixes included); no additional changes

## 0.2.2 (2026-09-27 — stable channel)

First stable-channel release of the 0.2.2 line — everything from the 0.2.2-pre previews, plus:

- **Workspace six-page navigation**: the console is organized as Project → Robots → Path planning → Preflight → Perform → Review, with the fleet panel, editor, rehearsal and replay each on their own page
- **Ten-language interface** with regional variants: Spanish (Latin America), French (Canada), Turkish, Portuguese (Brazil), Hebrew and Japanese join 简体中文 / 繁體中文 / English — auto-detected from the system (region first, then base language, English as fallback) and switchable in Settings. 繁體中文 comes as two variants — 繁體中文（台灣）and 繁體中文（香港）— each derived with its own regional glyph standard plus shared and per-region term tables; Macau (zh-MO) resolves to the Hong Kong variant. The language list shows each language in its own script, ordered A→Z by its English name; Hebrew runs a fully mirrored right-to-left layout while the field, the 3D view and the timeline keep their coordinate conventions (ADR-0028)
- **AI agent taken off the surface**: the sidebar entry, the assistant drawer and the "AI Assistant" preferences category are hidden behind one flag (`apps/console/src/aiFeature.ts`, ADR-0027). Nothing was deleted — the implementation and its smoke coverage stay in the tree
- **Editor/timeline pointer fix**: waypoint dragging and seek now map the pointer through the SVG's own transform instead of its bounding box, so clicks land where they look on letterboxed canvases
- **Update pipeline hardening**: dual-channel (Stable/Beta) manifests carry all macOS platform keys; update payloads are free of AppleDouble entries; the release script verifies dmg content (version + dual arch) and enforces strict codesign validation on both the signed bundle and the extracted payload; downloads install single-flight and never auto-restart during an armed/running show
- **Process robustness**: SIGTERM/SIGINT now shut the sidecars (simulator / multi-DS) down gracefully instead of leaving orphans squatting the ports
- **Release integrity**: sidecar scripts moved into `Contents/Resources/` so the app carries purely embedded signatures — an updater-installed app now passes `codesign --verify --deep --strict`

## 0.2.2-pre (2026-09-24 — preview channel)

- **Ten languages**: Spanish (Latin America), French (Canada), Turkish, Portuguese (Brazil), Hebrew and Japanese join 简体中文 / 繁體中文 / English — auto-detected from the system (region first, then base language, English as fallback) and switchable in Settings. 繁體中文 is now two variants — 繁體中文（台灣）and 繁體中文（香港）— each derived with its own regional glyph standard (啟動 vs 啓動, 舞臺 vs 舞台) plus a shared and a per-region term table, with Macau (zh-MO) resolving to the Hong Kong variant instead of an eleventh locale. The language list shows each language in its own script, ordered A→Z by its English name so the order never shifts when you switch; Hebrew runs a fully mirrored right-to-left layout while the field, the 3D view and the timeline keep their coordinate conventions (ADR-0028)
- **AI agent taken off the surface**: the sidebar entry, the assistant drawer and the "AI Assistant" preferences category are hidden behind one flag (`apps/console/src/aiFeature.ts`, ADR-0027). Nothing was deleted — the implementation, its keys isolation and its smoke coverage stay in the tree, and flipping one constant brings the feature back
- **Editor/timeline pointer fix**: waypoint dragging and seek now map the pointer through the SVG's own transform instead of its bounding box, so clicks land where they look on letterboxed (non-1:1) canvases

## 0.2.1-pre (first preview-channel pre-release)

- **Dual update channels**: choose "Latest (stable)" or "Preview (pre-release)" in Settings
- **Bilingual README**: English by default, Simplified Chinese variant linked at the top
- Fixes & polish: repository metadata (description/topics), safety-ladder tweaks

## 0.2.0 (unreleased — first public release)

- **First public release**: the simulator pipeline works end-to-end out of the box (`npm run sim` + packaged app with one-click fleet connect); the real-robot pipeline is open up to read-only telemetry
- **Show system**: one shared show clock (rate scaling, hold/resume), formation templates and a path editor (live 1.05 m separation & geofence validation, Choreo/PathPlanner/GhostAuto export), preflight panel, show recording with frame-by-frame replay (JSONL/CSV/WPILOG/show-report export)
- **Safety five-piece set**: spacebar global e-stop (system-wide), dry-test lock (locks every enable path during bench work), **first-enable safety ladder** (P1 5% / P2 25% / P3 100% progressive unlock with an unlock ceremony — double confirmation and a four-item checklist, unlocking always enters P1), multi-DS watchdog, three-layer motion gating (no motor objects in code + FPGA hard gate + DS permission chain)
- **Fleet management**: any team numbers (sim and real robots mixed), per-robot enable/e-stop/clear, battery & link status
- **AI agent**: built-in assistant with a Codex-style composer (+ context menu, model/permission/effort pickers by the input box, persistent sessions; bring your own key; presets for OpenAI / Claude (Anthropic) / DeepSeek / Zhipu (Z.ai) / Kimi (Moonshot), model lists aligned with each vendor's shipping API as of 2026-08), operating the app through a controlled tool layer — safety-chain operations are hard-coded out of reach
- **UI**: top icon-only nav bar (hand-drawn SVG), MK5i-swerve-style frame robots (2D/3D consistent: four-rail chassis + four corner wheel pods), native macOS menu (Check for Updates/Help/About), light/dark themes (follow system), Simplified/Traditional Chinese + English, Apple HIG control language
- **Distribution**: universal dmg (Apple Silicon + Intel), in-app auto-update (signature-verified), three install channels (Releases download / terminal / Homebrew)

## 0.1.x (2026-08 internal phase)

Internal development: architecture finalized (ADR-0001~0022), 2026-verified DS protocol, regression suite (21 GUI smokes), three-platform dev chain (macOS primary + Windows + Ubuntu). The public repository starts at 0.2.0; this era's history lives in the private archive.
