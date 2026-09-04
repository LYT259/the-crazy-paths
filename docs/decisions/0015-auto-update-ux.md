[简体中文](./0015-auto-update-ux.zh-CN.md) | **English**

# ADR-0015: ChatGPT-style auto-update UX + a show-safety gate

Date: 2026-08-26 · Status: Accepted

## Background

User instruction (2026-08-26): match the ChatGPT / Typeless update experience — on launch, when a new version is found, download automatically in the background; a download indicator in a corner; one click restarts into the update. Status: the in-app update foundation already landed with feat/inapp-update (full updater chain, silent startup check, verified release artifacts).

## Decision

1. **UX spec (§10.13, diffed item by item against the existing implementation)**: silent check at startup (exists) → on a new version, **automatic background download** (no confirmation, no dialog) → **progress badge** (corner, percent ring, dismissible, no forced upgrade) → when done, it becomes "restart to update"; **one click = installAndRestart**.
2. **Show-safety gate (this ADR's key difference)**: restarting is **forbidden** in armed/running/held states (badge clicks do nothing + tooltip explains); while the show-mode lock (ADR-0012 §10.7-1) is on, the badge hides; idle only. Rationale: restarting the master mid-show = deliberately triggering a watchdog full-stop; no mis-touch allowed — a modern update experience must bow to the safety-control essence of this system.
3. **Infrastructure unchanged**: Tauri updater (its check/download/install separation exactly supports "silent download, restart when chosen"); the update server = GitHub Releases (consistent with ADR-0007 v2); download failures skip silently and never block usage (reachability in China; manual download as fallback).
4. **Multi-device**: each device (§10.10) updates independently; before the master restarts, preflight hints at version consistency across devices.

## Consequences

- After feat/inapp-update merges, add increments per this spec (auto-download trigger, badge UI, the three safety-gate pieces);
- The safety-gate logic is a safety path: implementation must pass the multi-DS safety checklist lens (the restart button's disable conditions couple to the show state machine);
- The version-consistency hint joins the preflight gate's (§10.7-3) candidate green items;
- The difference from generic apps like ChatGPT (the safety gate) goes into RELEASE.md's update notes to manage expectations.
