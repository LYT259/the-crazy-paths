[简体中文](./0023-first-enable-safety-diag-rerun.zh-CN.md) | **English**

# ADR-0023: First-enable safety ladder & unlock ceremony, diagnostics bundle export, segment re-run

Date: 2026-08-30 · Status: Accepted

## Background

Real robots are on the bench (§10.20; NT read-only link verified 2026-08-29, dry-test lock active), and Phase 0 has only the DS enable three-state verification left. After triage (admission rule: which rehearsal/show uses it), four near-term milestone features were approved into the record (2026-08-30) — the first two are safety-chain items.

## Decision

1. **First-enable safety ladder (§10.21)**: P1 5% / P2 25% / P3 100% progressive unlock (robot-side clamping, reusing the clock-rate mechanism); manual confirmation to level up; no level changes in armed/running; level changes logged; preflight shows the current level.
2. **Dry-test-lock unlock ceremony (§10.21)**: unlocking = double-confirmation dialog + condition checklist (wheels off ground or field cleared / e-stop ready / observer in position / geofence configured) + logging; **unlocking always enters P1** — no direct full-performance path.
3. **One-click diagnostics bundle (§10.22)**: logs + replay references + project snapshot + hardware profile + version/system + link snapshot + alarms → a zip with a one-page manifest; **sanitized by default (never any keys/credentials)**; entries = the show-report page and the alarm banner.
4. **Segment re-run (§10.23)**: "again from segment N" = return → at-start check → re-arm → start from the segment's start point; only idle/held can initiate; double confirmation under the mode lock; shares the segment model with segment rehearsal.

## Consequences & discipline

- **The first two are safety-chain changes: implementation must pass the multi-DS safety checklist (AGENTS.md red line 4), with the verification method written into the commit message**; the P1 ladder must be in place before the first-enable verification day (phased "immediate");
- Diagnostics-bundle sanitization is a hard red line (extending §10.18 key isolation); the release checklist gains a "diagnostics-bundle content review" item;
- This ADR's number follows the numbering discipline: the repo max was 0022 before creation; this ADR takes 0023 (single-history public repo, no parallel-branch collision risk).
