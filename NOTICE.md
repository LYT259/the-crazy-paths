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
| Tauri v2 壳与插件（store/dialog/fs/shell/updater/process/global-shortcut，JS+Rust 两侧） | MIT / Apache-2.0 | tauri-apps/plugins-workspace |
| serde（Rust） | MIT / Apache-2.0 | serde-rs/serde |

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
| FRC 2026 场地图 + AprilTag 布局 | BSD-3 (WPILib) | wpilibsuite/allwpilib v2026.2.2 | 内置场地（scripts/season-fields-src → public/fields） |
| PathPlannerLib vendordep | MIT | mjansen4857/pathplanner | robot/ 端 vendordep（仅引用,未复制代码） |

## Referenced (Not Bundled)

| Project | License | Usage |
|---|---|---|
| AdvantageScope | BSD-3 | 备胎路径;WPILOG 格式参考 |
| ds-rs | MIT/Apache-2.0 | DS 协议实现参考 |
| OpenDS | Custom (robot testing only, no FIRST) | **只读参考,严禁复制代码**（AGENTS.md 红线 1） |

## Copyright

GHPaths 自有代码: Copyright 2026 GH-FRC. Licensed under Apache-2.0 (see LICENSE).
