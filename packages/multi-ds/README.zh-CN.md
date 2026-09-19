**简体中文** | [English](./README.md)

# @ghpaths/multi-ds

自研 multi-DS：一个进程内跑 N 个逻辑 Driver Station，分别向 N 台 roboRIO 发送使能心跳（FRC DS 协议）。默认按 sim 拓扑起 9001~9009 号段（`-- --count N --base-team 9001` 可调）；演控需求是 4~6 台机队。

## 进程契约（ADR-0002）

- 独立 Node 进程：`npm run ds`（入口 `src/main.ts`；真机编址加 `-- --config <file>`，见下）；
- 对 UI 暴露 localhost WebSocket 控制 API（端口 **5899**），消息类型见 `@ghpaths/show-protocol` 的 `MultiDsControl` / `MultiDsStatusMsg`（UI→DS：enable/disable/estop/clearEstop/…/uiPing；DS→UI：10Hz 状态广播含电池电压）；
- 不依赖 UI 存活：UI 崩溃/断连超过宽限期（默认 2s，`--grace-ms` 调整）后自动 disable 全部机器人；
- 协议实现只引用 `docs/protocol/ds-protocol-2026.md` 的事实与 FRCture / ds-rs（MIT/Apache-2.0）；
  **禁止复制 OpenDS 代码**——许可证红线，见 CLAUDE.md。

## 协议后端抽象（§10.14 / ADR-0016，2026-09-18 接线）

`src/backend.ts` 定义 `DsBackend` 接口与注册表；`src/main.ts` 只经 `requireBackend(ROBORIO_BACKEND_ID)` 取后端，
不再接触 `LogicalDs`、socket 或包格式。将来 Systemcore 后端以自己的 id 注册，控制 API、宽限期看门狗、状态广播一律不动。

roboRIO 后端（`RoboRioDsBackend`）不变量：实例在构造期由端点清单一次性建好；
指向不属于本后端的队号的指令，告警并拒绝——绝不懒创建未 `start()` 的实例
（没有 socket 的实例会把每一个包静默丢掉，包括急停）。

## 真机编址（--config，2026-08-29 落地）

默认仍是 sim 拓扑（127.0.0.1 + 端口区分，回归口径不变）。真机部署用 JSON 配置：

```json
{ "robots": [{
    "team": 9999,
    "localAddress": "10.TE.AM.5",
    "robotAddress": "roboRIO-TEAMNO-FRC.local",
    "controlPort": 1110, "robotPort": 1110, "statusPort": 1150
}] }
```

`npm run ds -- --config ds-endpoints.json`。端口省略即取 FRC 默认（控制 1110/状态 1150，见 ds-protocol-2026.md）。`localAddress` 用本机在机器人网的地址（DHCP 所得或 `scripts/setup-aliases.sh` 的 10.TE.AM.5 别名）。

## 安全检查单（改动本包必须逐条过，并写入提交说明）

1. 进程被 `kill -9`，机器人在 ~1s 内全部失效？（DS 看门狗路径，不得有任何"优雅保持使能"逻辑）
   —— 2026-08-18 sim 实测：✓（512ms，`npm run probe:ds` 第 3 关）
2. UI 断连宽限期到，全部 disable？宽限期可调但不可关闭？
3. estop 无法被任何自动逻辑复位，只允许显式 clearEstop？
4. 任何重连/热切换优化都不会跳过或延迟心跳周期？
5. 任何控制指令会不会懒创建"幽灵" LogicalDs（端点清单外的队号、从未 `start()` → 无 socket → 含急停在内的包被静默丢掉）？
   不得如此：后端按队号路由，未知队号告警并拒绝，实例集合在构造期固定。
   —— 2026-09-18 验证（`feat/ds-backend-wiring`：对 `--config` 外的队号发 enable/estop → 告警且忽略；sim 建链/使能/看门狗/急停四关仍全绿）
