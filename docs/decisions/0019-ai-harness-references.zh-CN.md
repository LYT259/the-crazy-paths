**简体中文** | [English](./0019-ai-harness-references.md)

# ADR-0019：AI 助手的 harness 参照——Codex 与 DSH

日期：2026-08-26 · 状态：已接受（ADR-0018 的实现层补充，不改变其任何决策）

## 背景

用户指令（2026-08-26）：AI 助手（§10.18）用来操控软件的 harness，参照两款开源实现——DSH（DeepSeek Harness）与 Codex harness。许可证已核实：openai/codex = **Apache-2.0**（Rust，OpenAI 定位 "open agent harness：会话状态/流式执行/工具调用/强制审批策略"）；deepseek-ai/deepseek-harness = **MIT**（2026-08-13 开源，19.9 万 star）。两者均与本项目 Apache-2.0（ADR-0017）兼容。

## 决策

1. **§10.18 增"参考实现"块**，四项借鉴：
   - **工具协议**（Codex）：JSON schema 声明式工具集 = 工具命令层的协议形态；
   - **审批分级**（Codex suggest/auto-edit/full-auto）：映射 AI 编辑三档——提议-人确认（默认）/ 低风险自动应用（重命名、导出）/ 高危永远人确认（改路径几何）；
   - **workspace**（DSH）：演出工程文件即 AI workspace，上下文注入对接 §10.19 活文档；
   - **插件化命令扩展**（DSH dsh-plugin）：工具命令层声明式注册，新命令随功能增长零改 harness 本体。
2. **不嵌入本体**：二者均为终端编码代理（Codex 是 Rust、DSH 面向终端），不适配 Tauri 应用内形态——借鉴 harness 骨架（agent loop / 工具注册表 / 审批分级 / 留痕）自研轻量应用内代理；许可证兼容意味着必要时协议级乃至代码级借用合法。
3. **安全红线不变**（ADR-0018）：审批分级不适用于安全链——安全链操作根本不在 AI 命令集中，无档位可言。

## 后果

- 工具命令层在实现前即有协议与审批模式的参照基准（降低自研 agent loop 的设计风险）；
- AI 编辑默认档位 = 提议 + 人确认（与演出安全文化一致）；
- 参考实现块随 harness 生态演进更新（Codex/DSH 均活跃迭代）。
