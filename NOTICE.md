# GHPaths — Third-Party Notices

This product includes software and assets developed by third parties:

## Runtime Dependencies

| Package | License | Source |
|---|---|---|
| React / React DOM | MIT | facebook/react |
| three.js | MIT | mrdoob/three.js |
| @react-three/fiber | MIT | pmndrs/react-three-fiber |
| opencc-js | Apache-2.0 | BYVoid/OpenCC (JS port) |
| ws | MIT | websockets/ws |
| @msgpack/msgpack | ISC | msgpack/msgpack-javascript |
| wpilog-parser | MIT | npm:wpilog-parser |
| Tauri v2 shell & plugins (store/dialog/fs/shell/updater/process/global-shortcut, JS + Rust sides) | MIT / Apache-2.0 | tauri-apps/plugins-workspace |
| serde (Rust) | MIT / Apache-2.0 | serde-rs/serde |

## Development Dependencies

| Package | License |
|---|---|
| TypeScript | Apache-2.0 |
| Vite | MIT |
| esbuild | MIT |
| playwright-core | Apache-2.0 |
| Tauri CLI v2 | MIT/Apache-2.0 |

## Bundled Assets

| Asset | License | Source | Usage |
|---|---|---|---|
| FRC 2026 field image + AprilTag layout | BSD-3 (WPILib) | wpilibsuite/allwpilib v2026.2.2 | Built-in fields (scripts/season-fields-src → public/fields) |
| PathPlannerLib vendordep | MIT | mjansen4857/pathplanner | robot/ side vendordep (referenced only, no code copied) |

## Referenced (Not Bundled)

| Project | License | Usage |
|---|---|---|
| AdvantageScope | BSD-3 | Fallback path; WPILOG format reference |
| ds-rs | MIT/Apache-2.0 | DS protocol implementation reference |
| OpenDS | Custom (robot testing only, no FIRST) | **Read-only reference; copying code strictly forbidden** (AGENTS.md red line 1) |

## Copyright

GHPaths own code: Copyright 2026 GH-FRC. Licensed under Apache-2.0 (see LICENSE).
