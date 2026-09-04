[简体中文](./0017-license-apache2.zh-CN.md) | **English**

# ADR-0017: GHPaths own code under Apache-2.0

Date: 2026-08-26 · Status: Accepted (finalized by user instruction)

## Background

User instruction (2026-08-26): "use Apache 2.0 for the license going forward". The repo has had no LICENSE file since 2026-08-18 (an engineering-log leftover); this decision clears that debt too.

## Decision

1. GHPaths' own code ships under **Apache-2.0** (including the robot-side code in robot/, same license as the repo).
2. **Landing checklist** (executed with the first license commit): LICENSE at the repo root (full Apache-2.0 text); `"license": "Apache-2.0"` in each package.json; NOTICE.md listing third-party assets and sources; one line each in README/AGENTS.md; copyright line "GHPaths contributors" (same style as PathBlender).
3. **Why**: the patent-grant clause (steadier community PRs and corporate collaboration); alignment with ds-rs (MIT/Apache-2.0 dual) eases two-way reuse; NOTICE/modification-marking suits the provenance discipline of multi-session collaboration.
4. **Compatibility check (all compatible)**: PPLib (MIT), Choreo/ChoreoLib (BSD-3), AdvantageScope and assets (BSD-3), ds-rs (dual), GHPathBlender core (MIT — the sister project's own settled decision stands). The OpenDS read-only red line (AGENTS.md red line 1) stands.
5. **Notes**: incompatible with GPLv2 (compatible with GPLv3) — if ffmpeg is introduced (ADR-0014), LGPL dynamic linking works and GPL components isolate as optional downloads; the release checklist gains "keep third-party LICENSE/NOTICE with the package"; FIRST field-asset terms still re-checked per §8.8 (assets aren't covered by the code license).

## Consequences

- Any new package/file defaults to Apache-2.0 (no per-item decisions); check licenses per AGENTS.md red lines when importing third-party code;
- The sister project GHPathBlender stays MIT (settled in its report); the dependency direction between the two projects is unaffected;
- This ADR precedes the LICENSE landing — the first implementation branch (any session) clears the landing checklist in passing.
