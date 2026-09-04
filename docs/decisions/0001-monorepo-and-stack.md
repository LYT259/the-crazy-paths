[简体中文](./0001-monorepo-and-stack.zh-CN.md) | **English**

# ADR-0001: Monorepo and tech stack

Date: 2026-08-18 · Status: Accepted

## Background

Report §6.2: development and maintenance are AI-tool-first; technology choices must account for AI maintainability (abundant training data, high generation quality).

## Decision

- **npm workspaces, single repo, multiple packages**: ships with node 25 / npm, zero extra toolchain; a painless pnpm migration is possible later;
- **TypeScript strict mode** repo-wide; packages consume each other via source (`main: src/index.ts`) with no separate build artifacts — internal consumption only; add publishing when needed;
- **UI: Vite + React 18**; the Tauri shell is deferred to packaging time — the UI is developed as pure web first; multi-DS as an independent process naturally sidesteps the browser's lack of raw UDP; sidecar vs. spawned process decided at packaging;
- Robot code lives in the same repo (`robot/`, generated from WPILib templates in Phase 0); vendordeps pinned to 2026 (ADR-0004).

## Consequences

- One clone shows the whole picture; types flow across ends (show-protocol is the single typed source of the protocol);
- Cost: source-direct imports require every consumer to run a bundler/tsc (true today); major upgrades (React 19 etc.) need evaluation first.
