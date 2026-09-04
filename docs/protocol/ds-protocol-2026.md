[简体中文](./ds-protocol-2026.zh-CN.md) | **English**

# FRC DS Protocol Notes (2026, clean-room reference)

> Purpose: the single in-repo source of truth for the multi-DS implementation.
> Facts are in two classes: **verified** (checked against primary sources 2026-08-18) and **to-be-verified on hardware** (settled by Phase 0 packet captures).
> Source red lines (see CLAUDE.md): copying OpenDS code is forbidden (read-only comparison); the FIRST whitepaper's port table is outdated and must not be cited.

## Verified facts (safe as design input)

| Item | Value | Basis |
|---|---|---|
| DS→roboRIO control packets | **UDP 1110**, ~**20 ms** period (50 Hz) | FRCture ds_to_rio; LibDS `frc_2015.c` (robot_interval=20) |
| roboRIO→DS status packets | **UDP 1150**, 20 ms, in response to control packets | FRCture rio_to_ds |
| Connection management | **TCP 1740** (roboRIO connects to the DS; tagged data: joystick descriptions / match info / console output) | FRCture |
| **Control packet layout (implemented)** | 6-byte untagged header: seq u16 ‖ commVer 0x01 ‖ control bits (eStop 0x80 / FMS 0x08 / enabled 0x04 / mode 0x03, 2=Autonomous) ‖ request bits (reboot 0x08 / restartCode 0x04) ‖ alliance u8. The tagged section (joysticks/countdown/date) is not needed for enable | FRCture ds_to_rio; implemented in `packages/multi-ds/src/packet.ts` |
| **Status packet layout (implemented)** | 8-byte header: seq u16 ‖ commVer ‖ status bits (eStop 0x80 / brownout 0x10 / codeStart 0x08 / enabled 0x04 / mode 0x03) ‖ trace bits (robotCode 0x20 / isRoboRIO 0x10 / disabled 0x01) ‖ battery u16 (XX+YY/256 volts) ‖ requestDate u8 | FRCture rio_to_ds; implemented in the same file |
| Enable semantics | Loss of DS packets → **NI NetComm-level watchdog cuts output** (user code cannot bypass), on the order of hundreds of ms; the sim endpoint emulates a 500 ms watchdog | FMS whitepaper + WPILib developers (Chief Delphi) |
| estop semantics | Control-packet eStop bit; on real hardware it latches until robot-code restart — the sim endpoint emulates the latch and unlocks via the restartCode request bit | FRCture |
| Why the official DS is single-instance | Fixed local port + single-team model (technical constraint, not policy) | Verified 2026-08-18 |
| FMS side (for reference; not used here) | DS→FMS UDP 1160 (local port 1145), TCP 1750; FMS→DS UDP 1121 (official events) / 1120 (offseason, operator confirm); on-field FMS DS→roboRIO uses UDP 1115 | FRCture |
| Port 1735 | SmartDashboard legacy from NT3 days; NT4 doesn't use it; ignored | FIRST docs |
| DS conventional address | The console sits at **10.TE.AM.5** (netmask 255.0.0.0, or /24 + gateway) | WPILib IP Configurations |

## To be verified on hardware (Phase 0, by priority)

1. **On-hardware packet comparison**: validate the implemented layouts against a real 2026 image (the sim loop already passes four gates: link-up / enable / 512 ms watchdog / estop latch);
2. **TCP 1740 tag list and interaction timing** (what the robot sends first after connecting, what the DS replies; whether enable depends on the TCP session — the sim doesn't implement TCP; robots enable on UDP control packets alone);
3. **How the roboRIO determines the DS address**: where status packets go, whether the source must be 10.TE.AM.5 — this directly shapes the six secondary-IP-alias implementation;
4. Differences of the 2026 image from FRCture's records, if any. Note: WPILib has frozen roboRIO maintenance (2026-05), so the protocol no longer drifts (ADR-0004).

## Capture & verification method

- Borrow a Windows machine (or the team's DS laptop) to run the official DS against one robot on the same network; save pcap via tcpdump/Wireshark;
- OpenDS is a runnable third-party DS (legal for testing) and can serve as a behavioral reference;
- sim/fake-robot's DS endpoint is implemented per these notes first; multi-DS talks to sim before real hardware;
- **Acceptance**: multi-DS enable → robot moves; kill multi-DS → robot disabled within ~1 s; estop → immediate disable with explicit recovery required.

## Clean-room discipline

Implementation code may come only from: these notes (facts), FRCture (protocol facts, uncopyrightable), and ds-rs (permissive license).
Any snippet of OpenDS / LibDS source entering this repository is a violation — including "translated" rewrites.
