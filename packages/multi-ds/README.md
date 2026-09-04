[简体中文](./README.zh-CN.md) | **English**

# @ghpaths/multi-ds

A homegrown multi-DS: one process runs 6 logical Driver Stations, each sending enable heartbeats (FRC DS protocol) to its roboRIO.

## Process contract (ADR-0002)

- Independent Node process: `npm run ds` (entry `src/main.ts`; for real-robot addressing add `-- --config <file>`, see below);
- Exposes a localhost WebSocket control API to the UI (port **5899**); message types in `@ghpaths/show-protocol`: `MultiDsControl` / `MultiDsStatusMsg` (UI→DS: enable/disable/estop/clearEstop/…/uiPing; DS→UI: 10 Hz status broadcast including battery voltage);
- Does not depend on the UI staying alive: after the UI crashes/disconnects beyond the grace period (default 2 s, tunable via `--grace-ms`) all robots are automatically disabled;
- The protocol implementation references only facts from `docs/protocol/ds-protocol-2026.md` and FRCture / ds-rs (MIT/Apache-2.0);
  **Copying OpenDS code is forbidden** — a license red line, see CLAUDE.md.

## Real-robot addressing (--config, landed 2026-08-29)

The default remains the sim topology (127.0.0.1 + port separation, regression baseline unchanged). Real-robot deployment uses a JSON config:

```json
{ "robots": [{
    "team": 9999,
    "localAddress": "10.TE.AM.5",
    "robotAddress": "roboRIO-TEAMNO-FRC.local",
    "controlPort": 1110, "robotPort": 1110, "statusPort": 1150
}] }
```

`npm run ds -- --config ds-endpoints.json`. Omitted ports fall back to the FRC defaults (control 1110 / status 1150, see ds-protocol-2026.md). `localAddress` is this machine's address on the robot network (from DHCP or the 10.TE.AM.5 alias set up by `scripts/setup-aliases.sh`).

## Safety checklist (every change to this package must pass item by item and record it in the commit message)

1. Process killed with `kill -9` → all robots disabled within ~1 s? (DS watchdog path; no "keep enabled gracefully" logic allowed)
   — verified on sim 2026-08-18: ✓ (512 ms, gate 3 of `npm run probe:ds`)
2. Grace period after UI disconnect expires → all disabled? Grace period tunable but cannot be turned off?
3. estop cannot be reset by any automatic logic; only explicit clearEstop?
4. No reconnect/hot-swap optimization may skip or delay the heartbeat period?
