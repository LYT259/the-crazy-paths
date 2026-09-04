[简体中文](./0019-ai-harness-references.zh-CN.md) | **English**

# ADR-0019: Harness references for the AI assistant — Codex and DSH

Date: 2026-08-26 · Status: Accepted (an implementation-level supplement to ADR-0018; changes none of its decisions)

## Background

User instruction (2026-08-26): the harness the AI assistant (§10.18) uses to operate the software should reference two open-source implementations — DSH (DeepSeek Harness) and the Codex harness. Licenses verified: openai/codex = **Apache-2.0** (Rust; OpenAI positions it as "an open agent harness: session state / streaming execution / tool calls / enforced approval policies"); deepseek-ai/deepseek-harness = **MIT** (open-sourced 2026-08-13, 199k stars). Both are compatible with this project's Apache-2.0 (ADR-0017).

## Decision

1. **§10.18 gains a "reference implementations" block**, four borrowings:
   - **Tool protocol** (Codex): a JSON-schema declarative toolset = the protocol shape of the tool-command layer;
   - **Approval tiers** (Codex suggest/auto-edit/full-auto): mapped to three AI-edit tiers — propose-with-confirmation (default) / low-risk auto-apply (rename, export) / high-risk always-confirmed (path geometry changes);
   - **Workspace** (DSH): the show project file is the AI workspace; context injection hooks into the §10.19 living document;
   - **Plugin-style command extension** (DSH dsh-plugin): declarative registration in the tool-command layer; new commands grow with features, zero harness-core changes.
2. **No embedding of either**: both are terminal coding agents (Codex is Rust; DSH is terminal-oriented), not a fit for an in-app Tauri form — borrow the harness skeleton (agent loop / tool registry / approval tiers / audit trail) and build a lightweight in-app agent ourselves; license compatibility means protocol-level or even code-level borrowing is legal if needed.
3. **Safety red lines unchanged** (ADR-0018): approval tiers do not apply to the safety chain — safety-chain operations are simply not in the AI command set; there is no tier for them.

## Consequences

- The tool-command layer has protocol and approval-mode references before implementation (lowering the design risk of a homegrown agent loop);
- The default AI-edit tier = propose + human confirmation (matching the show safety culture);
- The reference block updates as the harness ecosystem evolves (Codex/DSH both iterate actively).
