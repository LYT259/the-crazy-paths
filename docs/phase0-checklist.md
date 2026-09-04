[简体中文](./phase0-checklist.zh-CN.md) | **English**

# Phase 0 checklist: single-robot link verification (report §10)

**Prerequisite: hardware inventory (half a day)** — currently the top-priority action item; it decides the networking plan and the Windows dependency surface.

## 1. Hardware inventory

- [ ] Per robot: radio model (OpenMesh OM5P / Vivid-Hosting VH-109 / other)
- [ ] Per robot: roboRIO model (1 / 2.0) and image version (target: 2026)
- [ ] Team-number assignment table (fictional 9001~9006) and chassis color/layer mapping
- [ ] Show Mac: macOS version, wired ethernet (USB-C/Thunderbolt or dock), pre-grant local-network permission

## 2. Networking

- [ ] Field router/AP powered; SSID + WPA plan; 5 GHz channel survey (on-site interference)
- [ ] One robot joined to the network (pick the procedure by radio model, report §3.2 v1.2: OM5P via legacy Windows tool, VH-109 via web/Docker)
- [ ] Console wired into the router; `ping roboRIO-XXXX-FRC.local` succeeds

## 3. macOS preparation

- [ ] System Settings → Privacy & Security → Local Network: grant (or macOS 15.5+ subnet allowlist)
- [ ] `sudo ./scripts/setup-aliases.sh add` (add 1 team number first to verify, then all 6)
- [ ] If the firewall is on: allow inbound for GHPaths-related processes

## 4. NT4 verification

- [ ] AdvantageScope connects to the robot; odometry/pose visible
- [ ] nt-link prototype round-trip: receive pose, send command (struct encoding decided here)

## 5. DS protocol verification (first real-machine test of multi-DS)

- [ ] Packet capture: official DS (or OpenDS) talking to a robot; archive pcap into `docs/protocol/`
- [ ] Resolve every "to-be-verified" item in `docs/protocol/ds-protocol-2026.md`
- [ ] multi-DS minimal implementation passes three states: enable / stop-packet disable / estop
- [ ] Acceptance: `kill -9` the multi-DS process → robot disabled within ~1 s

## Exit criteria

All green → enter Phase 1 (two-robot PoC: two logical DS in parallel, clock-sync precision, simultaneous start/stop).
