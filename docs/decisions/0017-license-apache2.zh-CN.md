**简体中文** | [English](./0017-license-apache2.md)

# ADR-0017：GHPaths 自有代码采用 Apache-2.0 许可证

日期：2026-08-26 · 状态：已接受（用户指令定稿）

## 背景

用户指令（2026-08-26）："以后的 license 用 Apache 2.0"。仓库自 2026-08-18 起无 LICENSE 文件（工程日志遗留项），本决策一并清偿。

## 决策

1. GHPaths 仓库自有代码以 **Apache-2.0** 发布（含机器人端代码 robot/，随仓库同许可）。
2. **落地清单**（首个 license 提交执行）：仓库根 LICENSE（Apache-2.0 全文）；各 package.json 加 `"license": "Apache-2.0"`；NOTICE.md 列第三方资产与来源；README/AGENTS.md 各加一行；版权行写 "GHPaths contributors"（与 PathBlender 同风格）。
3. **选型理由**：专利授权条款（社区 PR 与企业协作更稳）；与 ds-rs（MIT/Apache-2.0 双许可）对齐便于双向复用；NOTICE/修改标注要求契合多会话协作的出处纪律。
4. **兼容性核查（全部兼容）**：PPLib（MIT）、Choreo/ChoreoLib（BSD-3）、AdvantageScope 及资产（BSD-3）、ds-rs（双许可）、GHPathBlender core（MIT，姊妹项目自有决策不变）。OpenDS 只读红线（AGENTS.md 红线 1）不变。
5. **注意**：与 GPLv2 不兼容（GPLv3 兼容）——ffmpeg 若引入（ADR-0014），LGPL 动态链接可行、GPL 组件隔离为可选下载；发版 checklist 增"第三方 LICENSE/NOTICE 随包保留"；FIRST 场地素材条款照旧按 §8.8 复查（素材不受代码许可覆盖）。

## 后果

- 任何新包/新文件默认即 Apache-2.0（无需逐个决定）；引入第三方代码时按 AGENTS.md 红线核对许可；
- 姊妹项目 GHPathBlender 维持 MIT（其报告已定稿），两项目互相依赖方向不受影响；
- LICENSE 落地前本 ADR 先行——首个实现分支（任一会话）顺手清偿落地清单即可。
