[简体中文](./0027-ai-agent-ui-dark-flag.zh-CN.md) | **English**

# ADR-0027: AI agent UI shipped dark — one feature flag, implementation kept

Date: 2026-09-23 · Status: Accepted

## Background

The in-app AI agent (§10.18; ADR-0018, harness references ADR-0019) is fully implemented: 9 tools, 4 permission tiers, show-time safety gate (never enable/e-stop/start), provider+key isolation in `ghpaths.ai.*`, persistent threads. It has never been validated on real robots in a performance — the 9·11 premiere's critical path (boundary-verify positioning, audio track, DS enable tri-state) did not include it. On 2026-09-23 the user asked for it to be taken off the show-control surface, explicitly **without** deleting the code, since it may be brought back later.

## Decision

1. **One flag module**: `apps/console/src/aiFeature.ts` — `AI_UI_ENABLED = false` is the master switch; `localStorage['ghpaths.ai.ui'] === 'on'` is a dev/smoke-only override (no UI control exposes it).
2. **Three gated surfaces**: the sidebar 智能体/Agent button (`Workspace.tsx`, class `.ai-entry`), the AI drawer (`App.tsx`), and the "AI 助手" category in Preferences (`Preferences.tsx` section list). All three read the same flag, so they appear or disappear together.
3. **Nothing is deleted**: `AiPanel.tsx`, `AiProviderSettings.tsx`, `aiAssistant.ts`, the `.ai-*` styles, the i18n keys and the `aiCtx` tool callbacks wired in `App.tsx` all stay in place and typechecked.
4. **The dark path stays under the gate**: `v16-smoke` asserts the default state (no sidebar entry, no Preferences category) and then flips the override to prove the entry, drawer and provider settings still work; `v17-smoke` runs the whole panel suite with the override on.
5. **Re-enabling is a one-line change** on a normal feature branch — no data migration, since existing `ghpaths.ai.*` keys and threads were never touched.

## Consequences & discipline

- Dead-code risk: code nobody sees tends to rot. Mitigated by the two suites above executing the flag-on path in every `npm run regression`; if they go red, either fix the agent or retire it through a superseding ADR — do not silently drop the coverage.
- Security posture is unchanged: keys stay in `ghpaths.ai.key` only, and the diagnostics bundle still never references them (red line of ADR-0023, checked by `diag-smoke`).
- ADR-0018/0019 keep their "Accepted" status — this ADR only changes visibility of the surface, not the protocol or harness decisions they record. `docs/architecture.md` notes the dark state next to the console description.
- Numbering discipline: max ADR number across all local branches was 0026 before creation, so this takes 0027.
