[简体中文](./RUNBOOK.zh-CN.md) | **English**

# GHPaths Show-Day Runbook (§10.8-1)

> Written for the operator on show day. Goal: follow it in order for a safe start; when something breaks, walk the decision tree.
> First edition 2026-08-26; iterated with every rehearsal/show — tool gaps found while writing go into the gap list at the end.

---

## 1. Setup checklist (the day before)

| # | Item | Action | Verify |
|---|---|---|---|
| 1 | Show Mac | Fully charged + power adapter | Battery ≥80% |
| 2 | GHPaths app | Double-click to open (first install: docs/RELEASE.md, three channels) | First-run wizard appears → "Get started" |
| 3 | Network permission | macOS prompt on first robot connection → **Allow** | Preflight panel shows multi-DS ✓ |
| 4 | Multiple IPs (real-robot mode) | `sudo ./scripts/setup-aliases.sh add` | Output shows 6 aliases OK |
| 5 | Backup | Export the latest show bundle (editor → save bundle) to a USB stick | File on the stick |
| 6 | AdvantageScope (optional fallback) | Installed; aggregation forwarder `npm run aggregate` works | AS connects to ws://<console-IP>:15810 |

## 2. Show-day preflight (30 minutes before)

1. **Open GHPaths** → wait for backends to auto-start (green dots for "simulated robots" and "multi-DS" in the top panel)
2. **Click "Preflight"** → check each item:
   - [ ] multi-DS connected ✓
   - [ ] Robots online 6/6 ✓
   - [ ] Battery voltage (yellow ⚠ <11.5 V: watch; red ✗ <11.0 V: swap battery)
   - [ ] Robots at start (each ≤0.15 m from its path start)
   - [ ] Free disk ≥5 GB
   - [ ] No collision warnings (if any → fix in the editor, re-check)
   - [ ] Recording buffer clean (previous take exported or none)
3. **Enter show mode** (🎭 button → confirm):
   - Speed locked to 1.0×, path editing hidden, e-stop button prominent

## 3. Starting the show

1. Confirm everyone is in the safe zone
2. Click **"Start Show"** — all six robots start together; recording starts automatically
3. Available during the show:
   - **Hold** (clock freezes, robots hold position)
   - **Resume**
   - **End Show** (full stop + disable)
   - **E-stop** (red button on any robot card, latching; release via "Clear e-stop")
   - **N-key cue note** (rehearsal note, visible in replay)

## 4. After the show

1. **Export log** (JSONL) + **export WPILOG** (opens directly in AdvantageScope) + **show report** (Markdown)
2. Export before quitting (closing with unexported data triggers an intercept prompt)

---

## 5. Failure decision trees

### R0X offline / lost
```
Card shows "lost"
├── Was the robot moving?
│   └── Yes → it stops by itself (safety chain; don't panic)
├── Check robot-side power / ethernet / radio LEDs
├── Restart the robot (power-cycle the roboRIO)
│   └── After recovery the card returns to "disabled" → re-enable → at-start → restart (or resume from segment)
└── Unrecoverable → use segment-rehearsal mode to skip that robot; the rest continue
```

### multi-DS lost
```
Top bar shows "multi-DS not connected"
├── In the Tauri shell → panel: Stop, then Start
├── Browser dev mode → restart `npm run ds` in a terminal
└── Still failing → check port 5899: lsof -i :5899
```

### Console crash / white screen
```
UI white screen or unresponsive
├── Robots have stopped themselves (clock loss >750 ms → full stop — safety chain guarantees it)
├── Reopen GHPaths → edits auto-recover (localStorage autosave)
├── Preflight → re-arm → resume from the current segment (time does not rewind)
└── Data was recorded in memory in real time; if unexported after restart → intercept prompt → export
```

### Clock-jump warning
```
Robot fault shows "clock jump"
├── This is the jump guard working correctly (not a bug) — the robot holds position
├── Check whether the console Mac slept or stalled
└── After clearing: stop → arm → start (the only fault-reset path)
```

### Low battery
```
Preflight or a card shows <11.0 V
├── Before the show → swap battery, re-position
└── During the show → decide by remaining runtime: short acts can finish; swap between segments for long ones
```

---

## 6. Suggested staffing

| Role | Count | Duties |
|---|---|---|
| Operator | 1 | Runs the console (start/hold/e-stop) |
| Observer | 1 | Watches the field; verbally calls e-stop to the operator |
| Mechanic | 1 | Robot placement / battery swaps / physical e-stop (red button in the driver station) |

> Physical e-stop > software e-stop: at any moment the mechanic can press the robot's physical e-stop button directly.

---

## Gap list (tool gaps found while writing this → source of the next real-feature batch)

- [ ] Segment rehearsal has no dedicated UI entry (currently "deploy rehearsal" + per-robot enable combined; acceptable but not one-click)
- [ ] Robot-side log download (roboRIO WPILOG pull) — Phase 4
- [ ] One-click scene recovery after a crash (today manual: reopen → preflight → arm → start) — Phase 4
- [ ] Link-quality panel (latency/loss visualization) — Phase 4
