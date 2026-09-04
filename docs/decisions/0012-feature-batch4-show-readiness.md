[简体中文](./0012-feature-batch4-show-readiness.zh-CN.md) | **English**

# ADR-0012: Fourth batch, 3 items (the last batch under the admission rule) + show-readiness list

Date: 2026-08-25 · Status: Accepted

## Background

After v1.9 set the admission rule ("before entering the record, answer which rehearsal/show will use it"), the user asked for more feature suggestions. Triage found only 3 items clear the bar; at the same time, 4 non-functional work items were confirmed as more valuable than new features. The user confirmed all into the record.

## Decision

1. **3 items in (§10.7, the closing brainstorm batch)**: show-mode lock (force 1.0x / no editing / prominent e-stop / double confirmation, Phase 3); rehearsal cue notes (show-clock marks + remarks, visible in replay and the next rehearsal, Phase 3); pre-show preflight gate (the startup self-check upgraded to a go/no-go where all-green is required to arm, Phase 3).
2. **Closing statement**: no more brainstorm-style admissions; new features must be driven by real rehearsal/show feedback or user instruction; §10.7 changes must cite a source date.
3. **Show-readiness list (§10.8, non-functional)**: the show-day runbook (zero code, and the right way to discover real features); a full-field sim stress baseline (the only real-machine feel before Phase 0); the "Show Edition 1.0" premiere scope cut (finalized when Phase 3 starts); the Phase 0 hardware inventory (the user-side top priority, unchanged).

## Consequences

- The feature list is now capped: three parity batches (v1.7) + show ops (v1.8) + batch 3 (v1.9) + this batch = 28 items in, 8 excluded;
