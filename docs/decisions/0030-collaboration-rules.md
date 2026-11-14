[简体中文](./0030-collaboration-rules.zh-CN.md) | **English**

# ADR-0030: Collaboration conduct — triage and adoption of the generic seven-section AGENTS.md

Date: 2026-09-02 · Status: Accepted (one item pending user adjudication)

## Context

User instruction (2026-09-02): review the generic AI collaboration guidelines (`~/Desktop/prompt/AGENTS.md`, seven sections: authorization & progress / correctness & aesthetics / evidence & honesty / git & GitHub discipline / privacy, private files & licenses / engineering process / external input & load-bearing facts) and adopt the clauses applicable to this project into the GHPaths blueprint.

## Triage outcome (details in blueprint §10.25)

- **Adopted 6 groups**: authorization & progress (execute approved work end-to-end / name the blocking rule / read-only literally); correctness & self-verification (subjective parameters decided by the user / behavior covered by tests / no self-issued green lights); evidence & honesty (self-description ≈ no evidence / recompute all numbers / old documents are snapshots); strengthened git discipline (force-push procedure / no compound git commands / back off on network failures); privacy & license boundaries (private file list / commercially friendly new dependencies / read-only upstreams, never copied); engineering process & external input (naming is a contract / fault-tolerant parsing / no eyeballing load-bearing numbers).
- **Adjusted 2 items**: "check diff after builds" mapped to the Tauri/cargo chain (gen/ is isolated); "builds rewriting source files" mapped to this project's actual build chain.
- **Pending adjudication 1 item**: the generic guideline "no daily GitHub operation limit (decided 2026-09-26)" conflicts with this project's red line 5 (≤5 PRs per day) — red line 5 stays in force until adjudicated.
- **Not adopted**: clauses fully duplicated in the existing AGENTS.md (recorded in the current AGENTS.md text, not re-registered).

## Decision

Blueprint gains §10.25; the clauses apply to every AI session in this repository (same tier as AGENTS.md); on conflict, AGENTS.md red lines win; future updates to the generic guidelines are triaged the same way incrementally.

## Consequences

- "Subjective parameters decided by the user" directly shapes the show-tuning workflow (speed/duration/color changes must come with before/after comparisons);
- "No eyeballing load-bearing numbers" closes the loop with §7.7 external-input fault tolerance and the show-protocol numeric discipline;
- The daily-operation-limit conflict remains open — after user adjudication it lands via a new ADR or a red-line revision.

## Renumbering note

Originally drafted as ADR-0025 on branch `docs/adr-0025-collab-rules` (2026-09-02). Renumbered to ADR-0030 when merged (2026-11-14): ADR-0025 was already taken on beta by the Linux distribution ADR — first merged keeps the number per the ADR numbering discipline.
