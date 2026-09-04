[简体中文](./0011-feature-batch3.zh-CN.md) | **English**

# ADR-0011: Third feature batch — 6 items in + a new-feature admission rule

Date: 2026-08-22 · Status: Accepted

## Background

After v1.7 (feature parity, 10 items) and v1.8 (show ops, 9 items), the user asked "what other features could be added". Repo status checked (already-implemented items like battery monitoring excluded; local check, no network): all 6 below are uncovered, each with a real scenario. The user confirmed all into the record.

## Decision (6 items in; mapping in report §10.6)

1. **One-click return**: before/after a show, robots automatically drive back to their path starts at safe low speed, closing the loop with the at-start check — manual carrying becomes one button. → Phase 3
2. **Robot-side log download**: pull roboRIO WPILOG/DataLog to the console. A v1.7 triage miss (AS has Download Logs); on-robot logs cover forensics beyond what the NT stream shows. → Phase 4
3. **Localization-quality monitoring**: live drift display + AprilTag correction event markers; localization health at a glance during rehearsal. → Phase 3 optional
4. **Full-show automated regression testing**: headless sim runs a whole show, asserting arrival accuracy / event timing / no collisions; an extension of the probe culture and a moat for the AI-maintenance model. → with the Phase 3 editor
5. **Link-quality panel**: NT RTT/loss, DS link state, clock-offset history + on-site WiFi channel survey aid — the landing countermeasure for §12 "stage WiFi interference". → Phase 4
6. **Show report generation**: automatic Markdown summary per show (events/warnings/separations/batteries/replay references). → Phase 4

## Decision (admission rule, effective from this ADR)

**Before any new feature enters the record it must answer "which rehearsal/show will use it"** — no answer, no entry. Feature-list growth is driven by real usage pain; the three brainstorm batches (v1.7/v1.8/v1.9) close here; from now on, rehearsal feedback rules.

## Consequences

- One-click return reuses path infrastructure but needs its own safety review (low-speed autonomous motion in people/obstacle environments — within the multi-DS safety checklist's scope);
- Regression testing needs sim to support scripted whole-show driving (arm→start→assert), a fake-robot capability extension;
- The feature surface converges here: the largest remaining uncertainty is still Phase 0 on-hardware verification.
