[简体中文](./0029-local-multi-harness-coordination.zh-CN.md) | **English**

# ADR-0029: Local multi-harness task coordination with staged enforcement

Date: 2026-10-28 · Status: Proposed

## Background

GHPaths is developed by multiple AI harnesses and linked worktrees. Its existing blueprint, engineering logs and branch discipline record decisions and completed work, but they do not provide a live registry of who is currently changing what. Past ADR number collisions, incomplete session records and a leftover documentation worktree demonstrate the resulting coordination gap.

PathBlender has a private `.agent-board` that addresses the same problem. The user approved adopting its complete coordination capability for GHPaths, with enforcement introduced incrementally rather than enabling every client hook at once. UI unification is a separate sub-project and is outside this ADR.

## Decision

### 1. Three records, three responsibilities

- **`.agent-board/`** is the live registry of active, paused and handed-off work, including ownership, scopes, worktree and handoff/result links.
- **`engineering-log/`** records daily Goals, Completed Work and verification evidence. It is not a future-plan queue.
- **`GHPaths_项目蓝图.md`** records long-lived product decisions, current contracts and historical supersession. Historical snapshots are not current-state evidence.
- **`AGENTS.md` and `CLAUDE.md`** contain operating rules only and remain byte-identical.

These stores link to one another; they do not duplicate full task histories.

### 2. Independent, private GHPaths board

Deploy a GHPaths-owned `.agent-board/` in the main worktree. All linked worktrees resolve the same state through the Git common directory. PathBlender and GHPaths never share task state, receipts, backups or integration identifiers.

The board implementation, state, generated view, tests, integration records and backups are local-only. Exclude `.agent-board/` through both `.gitignore` and the shared `.git/info/exclude`; never force-add it.

The implementation uses Python's standard library and Git only. State writes use an OS file lock, schema validation, same-directory temporary files, `fsync` and atomic replacement. Corrupt or missing state fails closed and is never silently reset. `BOARD.md` is generated from `state.json` and is never edited manually.

Unlike the reference implementation, read-only commands such as `list`, `show`, `snapshot` and `doctor` must not rewrite state or receipts.

### 3. Complete task lifecycle and conflict model

Support `init`, `list`, `show`, `claim`, `add`, `drop`, `check`, `heartbeat`, `pause`, `resume`, `handoff`, `accept`, `finish`, `cancel`, `doctor` and `hook`.

A task records a unique id, `harness:session` owner, title, non-empty scopes, absolute worktree, status, timestamps and note. Status is one of `active`, `paused`, `handoff`, `completed` or `cancelled`. Active, paused and handoff tasks all retain their scopes; age alone never releases ownership. Finish and cancel require a result or reason. Handoff requires a note and a different owner, and ownership changes only when the new owner accepts.

Scopes are:

- `path:<repo-relative-path>` — a file or directory, including descendants; no absolute paths, traversal or glob syntax;
- `task:<stable-task-key>` — prevents exact duplicate requests, not semantic deduplication;
- `resource:<shared-resource>` — coordinates repository-wide operations;
- `all` — exclusive project access.

Initial GHPaths resources include `beta`, `version`, `release`, `desktop-install`, `robot-deploy`, `regression` and `private-docs`. A task must claim every scope it needs atomically. The same worktree may host only one active writer. Ownership checks apply to every mutation.

### 4. Worktree discipline

New implementation, documentation and experiment work uses a separate branch and worktree based on `beta`; the main worktree remains on `beta`. Board claims name their actual worktree. Completion requires all spawned writers and background commands to finish before closing the task.

Only clean worktrees whose branches are fully merged may be pruned. Existing, unmerged, dirty or externally paused worktrees are never removed by board commands. The pre-existing language-research worktree is not cleaned up as part of this project.

### 5. Native hooks with staged activation

The target is complete native coordination for ChatGPT Desktop, ZCode Desktop, DeepSeek Harness Desktop and Kimi Code CLI, not a CLI-only board.

- `SessionStart` and `UserPromptSubmit` provide the current owner identity and concise coordination rules.
- `PreToolUse` checks direct edits against `path:` scopes and other operations against their required resources.
- Recognized read-only commands are allowed without a claim. Known project operations use explicit resources instead of defaulting every command to `all`. Unknown or write-capable shell commands fail closed and require `all`.
- Every hook first verifies the Git common directory. Other repositories are unaffected.
- Hook launchers locate `board.py` relative to themselves and use an installer-resolved Python interpreter, eliminating repository-path and interpreter hardcoding.

Activation starts with Kimi. A real interactive session must verify context injection, unclaimed-edit denial, claimed-edit approval, pause/resume and path relocation before another harness is enabled. Each subsequent harness requires its own real-session evidence. Configuration-only or child-process smoke results are not reported as live activation.

Installation preserves timestamped backups and changes only GHPaths-owned entries. Existing PathBlender entries are not removed or rewritten. A broken foreign hook is reported as an external blocker, not silently deleted. Clients without real verification remain explicitly unenabled.

### 6. Diagnosis and failure behavior

`doctor` checks board readability and writability, schema validity, common-directory routing, launcher/interpreter resolution and configured hook target existence. It distinguishes installed, loaded, verified and stale states. A missing hook target or invalid configuration is an alarm, not a silent pass.

Hooks fail closed for GHPaths operations when scope or state cannot be determined. They are cooperative tooling, not an operating-system sandbox: external editors, manual terminals and clients without loaded hooks remain outside its enforcement boundary.

Integration receipts contain only the latest event timestamp, owner, tool and decision. They never store prompts, tool arguments, credentials or file contents.

### 7. Verification and delivery stages

The board test suite uses temporary repositories and covers concurrent claims, atomic multi-scope claims, parent/child and case-insensitive path conflicts, task/resource conflicts, same-worktree exclusion, pause/handoff retention, ownership, corrupt state, crash lock release, relocation, read-only commands and all four harness protocols.

The GHPaths change separately reports:

1. design accepted;
2. board and tests implemented;
3. automated board and repository checks passed;
4. Kimi real-session verification passed;
5. each other harness verified or explicitly left disabled with a blocker;
6. private blueprint/rules/log records synchronized.

No stage is inferred from a previous one. Product robot code, DS/NT protocols, safety gates and UI appearance are unchanged by this project.

## Consequences

- GHPaths gains one live coordination surface without making the blueprint or engineering logs a real-time lock.
- Initial terminal operations remain conservative, but known read-only and project-specific commands avoid unnecessary global serialization.
- Full enforcement is intentionally gated by real client evidence. Unsupported or unverified clients must not be described as protected.
- Two independent boards add maintenance cost; shared implementation changes must be ported deliberately and reviewed for repository-specific resources and privacy rules.
- ADR numbering was checked across local and remote branches: 0028 was the maximum before this decision, so this ADR takes 0029.
