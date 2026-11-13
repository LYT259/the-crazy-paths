# GHPaths Local Multi-Harness Coordination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build GHPaths's private, complete multi-AI task board and enable repository-scoped native enforcement through real-session, per-harness verification.

**Architecture:** A Python-standard-library board lives only in the main worktree's ignored `.agent-board/`; linked worktrees share its state through Git-common-directory routing. Tracked product documentation stays on `feat/local-agent-board`, while private code, state, tests, receipts and backups never enter Git. Native hooks are installed idempotently and activated Kimi-first, then one harness at a time after real interactive evidence.

**Tech Stack:** Python 3 standard library (`unittest`, `fcntl`, `pathlib`, `json`, `tomllib`), Git, POSIX shell, existing GHPaths npm typecheck tooling.

**Spec:** `docs/decisions/0029-local-multi-harness-coordination.zh-CN.md` (English companion: `0029-local-multi-harness-coordination.md`)

## Global Constraints

- The approved ADR is authoritative; do not import later PathBlender schema or pause/resource semantics.
- `.agent-board/` implementation, state, tests, receipts, logs and backups are private; never `git add -f` them.
- The main worktree remains on `beta`; tracked changes occur only on `feat/local-agent-board` in its existing linked worktree.
- Use Python standard library and Git only; do not install packages or access the network.
- Active, paused and handoff tasks all retain every scope; one worktree has at most one active writer.
- Read-only board commands never rewrite state or receipts; missing/corrupt state fails closed without reset.
- Do not modify product robot code, DS/NT protocols, safety gates or UI appearance.
- Do not remove or rewrite PathBlender-owned hooks, delete existing worktrees, push, create PRs, merge, tag or publish.
- Set `PYTHONDONTWRITEBYTECODE=1` for Python test and CLI commands.
- Use `GHPATHS_MAIN` for the main worktree, `GHPATHS_WORK` for the feature worktree and `BOARD="$GHPATHS_MAIN/.agent-board"` in commands; do not write personal absolute paths into tracked documents.

## Review Focus

- A paused, stale or handed-off task could accidentally release a conflicting path, task key or worktree; Task 2 pins retention and ownership.
- A moved repository or stale Python path could silently disable hooks; Tasks 4 and 5 pin relative launchers and `doctor` alarms.
- Unknown shell commands could bypass coordination while common read-only commands become unusable; Task 3 pins fail-closed routing and explicit GHPaths resources.
- Installation could delete unrelated PathBlender hooks or affect another repository; Tasks 4 and 5 pin exact ownership filtering and foreign-configuration preservation.
- A config file or subprocess smoke could be misreported as live client activation; Task 7 requires real client evidence or an explicitly disabled/blocker state.

---

### Task 1: Atomic state store and scope primitives

**Files:**
- Create: `.agent-board/board.py` in `GHPATHS_MAIN` (private)
- Create: `.agent-board/test_board.py` in `GHPATHS_MAIN` (private)

**Interfaces:**
- Produces: `Denied`, `atomic(path, text)`, `clean_scope(value)`, `covers(held, wanted)`, `overlaps(a, b)`, `validate_state(state)`, `Board.init()`, `Board.snapshot()`, `Board.render(state)`, `Board.transaction(initialize=False)`.
- State: `{schema: 1, tasks: [], events: [], integrations: {}}`; `state.json` is authoritative and `BOARD.md` is generated only after mutations.

- [x] **Step 1: Write failing storage and scope tests**

Add `BoardTests.test_corrupt_missing_or_unknown_state_fail_closed`, `test_read_only_commands_do_not_mutate_state`, `test_scope_normalization_and_rejection`, and `test_transaction_crash_releases_os_lock`. Assert corrupt bytes remain unchanged, `snapshot()` preserves file bytes and mtimes, parent paths cover descendants, case-folded aliases collide, and `../`, absolute paths, whitespace and globs are rejected.

- [x] **Step 2: Run the tests and confirm the implementation is absent**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: FAIL during import because `board.py` does not yet define the storage interfaces.

- [x] **Step 3: Implement the state store and scope primitives**

Implement the Interfaces above using a 2-second nonblocking `fcntl.flock` retry loop, schema validation, mode-0600 same-directory temporary writes, file and parent-directory `fsync`, and `os.replace`. `snapshot()` acquires `fcntl.LOCK_SH`, validates the state and returns a deep copy without any write; `init()` is the only command that creates missing state.

- [x] **Step 4: Run the storage tests**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: all Task 1 tests PASS; corrupt-input fixtures retain their original bytes.

- [x] **Step 5: Record a private checkpoint**

Run the full private suite and save output under `.agent-board/test-results/task-1.txt`; do not stage or commit private files.

### Task 2: Complete task lifecycle and conflict enforcement

**Files:**
- Modify: `.agent-board/board.py`
- Modify: `.agent-board/test_board.py`

**Interfaces:**
- Produces: `Board.claim(owner, title, scopes, worktree, note='')`, `Board.update(action, ident, owner, note='', scopes=None, target=None)`, `Board.accept(ident, owner, worktree)`, `Board.check(owner, scopes, worktree=None)`, `Board.receipt(harness, owner, event, tool='', decision='context')`.
- Actions: `add`, `drop`, `heartbeat`, `pause`, `resume`, `handoff`, `finish`, `cancel`; valid resources are `beta`, `version`, `release`, `desktop-install`, `robot-deploy`, `regression`, `private-docs`.
- CLI: `main(argv=None)` exposes every command named in the ADR, including read-only `list`, `show` and `snapshot`.

- [x] **Step 1: Write failing lifecycle tests**

Add tests for eight concurrent claims with one winner, atomic multi-scope conflict rollback, same-worktree exclusion, exact task/resource conflicts, parent/case path conflicts, wrong-owner rejection, required finish/cancel notes, and handoff accept semantics. In `test_pause_handoff_and_stale_tasks_retain_every_scope`, assert another owner cannot claim the same path, task key or worktree while the original task is paused, stale or handed off.

- [x] **Step 2: Run lifecycle tests and verify failure**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: FAIL because lifecycle methods are undefined.

- [x] **Step 3: Implement lifecycle operations**

Implement the Interfaces above. `claim` resolves the worktree and validates all scopes before one transaction; `update` checks ownership and active status; `drop` cannot empty scopes; `resume` rechecks conflicts; `handoff` requires a different `harness:session` and note; `accept` is the only ownership transfer; closed tasks remain as audit history and no longer conflict. Add the `argparse` CLI dispatcher so each ADR command maps to exactly one Board method and read-only commands use the non-mutating read path.

- [x] **Step 4: Run the complete board suite**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: all Task 1–2 tests PASS, including paused/handoff scope retention and one concurrent winner.

- [x] **Step 5: Record a private checkpoint**

Save the full test output under `.agent-board/test-results/task-2.txt`; do not commit private files.

### Task 3: Tool and shell scope routing

**Files:**
- Modify: `.agent-board/board.py`
- Modify: `.agent-board/test_board.py`

**Interfaces:**
- Produces: `file_scope(path, cwd)`, `board_command(command, owner, cwd)`, `needed(tool_name, tool_input, cwd, owner)`, `belongs(cwd)`.
- GHPaths mappings: `npm run regression` → `resource:regression`; `npm run release` → `resource:release` + `resource:version`; version-bump scripts → `resource:version`; desktop install → `resource:desktop-install`; robot deploy → `resource:robot-deploy`; beta merge/integration commands → `resource:beta`; private-document edits → `resource:private-docs` plus their path scopes.

- [x] **Step 1: Write failing routing tests**

Test direct Edit/Write/MultiEdit paths, patch moves, read-only Git/file commands, exact board-command owner matching, foreign-repository passthrough and unknown mutators. Assert `npm run regression` needs `resource:regression`, an unrecognized write-capable shell needs `all`, `git status --short` needs no scope, and a compound command disguised as a board or read-only command is rejected.

- [x] **Step 2: Run routing tests and verify failure**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: FAIL because routing helpers are undefined.

- [x] **Step 3: Implement deterministic scope routing**

Implement the Interfaces above with dedicated read-tool allowances, repository-relative path normalization, exact board-command token matching and common-directory comparison. Parse only explicitly recognized simple commands; any compound, ambiguous, unknown or write-capable shell fails closed to `all`. Private docs additionally require `resource:private-docs`.

- [x] **Step 4: Run the complete board suite**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: all Task 1–3 tests PASS; unrelated temporary repositories remain unaffected.

- [x] **Step 5: Record a private checkpoint**

Save output under `.agent-board/test-results/task-3.txt`; do not commit private files.

### Task 4: Native hook protocol, relative launcher and diagnostics

**Files:**
- Create: `.agent-board/hook.sh`
- Modify: `.agent-board/board.py`
- Modify: `.agent-board/test_board.py`
- Create: `.agent-board/INTEGRATION.md`

**Interfaces:**
- Produces: `hook(harness)`, `doctor(home=None)`, and launcher `hook.sh <chatgpt|zcode|deepseek|kimi>`.
- Native events: `SessionStart`, `UserPromptSubmit`, `PreToolUse`; Kimi context uses `{message}`, other harnesses use `hookSpecificOutput.additionalContext`; denial exits 2.

- [x] **Step 1: Write failing protocol and relocation tests**

For all four harnesses, test lifecycle context, denied unclaimed edit, allowed claimed edit, outside-project passthrough and receipt minimization. Copy the board to a second temporary repository and verify the relative launcher still works. Assert `doctor` distinguishes READY from NOT READY for a missing board, corrupt state and nonexistent configured hook target without changing state bytes.

- [x] **Step 2: Run protocol tests and verify failure**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: FAIL because `hook`, `doctor` and `hook.sh` are absent.

- [x] **Step 3: Implement native hooks and diagnostics**

Inject only owner identity and concise rules. On PreToolUse, call `needed` and `Board.check`; allow no-scope operations, emit minimal latest receipts and never persist prompts, arguments or file contents. Make unexpected exceptions fail closed. `doctor` reports installed/loaded/verified/stale as separate states.

- [x] **Step 4: Implement a relocatable launcher**

`hook.sh` resolves its own directory and invokes `board.py` with the Python interpreter recorded by the installer; it contains no repository absolute path. Any nonzero Python result becomes exit 2 with a GHPaths-specific error.

- [x] **Step 5: Run the complete board suite and record evidence**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v`
Expected: all Task 1–4 tests PASS. Save output and initial doctor output under `.agent-board/test-results/` and document verified versus unverified states in private `INTEGRATION.md`.

### Task 5: Idempotent staged installer

**Files:**
- Create: `.agent-board/install_integrations.py`
- Create: `.agent-board/test_installer.py`
- Modify: `.agent-board/hook.sh`
- Modify: `.agent-board/INTEGRATION.md`

**Interfaces:**
- CLI: `install_integrations.py [--dry-run] [--home PATH] [--base PATH] [--only chatgpt|zcode|deepseek|kimi]`.
- Preserves unrelated configuration; creates timestamped mode-0700 backups; uses DeepSeek plugin id `ghpaths-local-coordination`; updates only entries owned by this GHPaths board.

- [x] **Step 1: Write failing installer tests in temporary homes**

Cover dry-run zero writes, single-harness selection, idempotent rerun, preservation of foreign PathBlender entries and unrelated settings, timestamped backup manifests, Kimi TOML validity, DeepSeek plugin uniqueness and alarm on a pre-existing broken foreign hook without deleting it.

- [x] **Step 2: Run installer tests and verify failure**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_installer.py" -v`
Expected: FAIL because the installer is absent.

- [x] **Step 3: Implement staged, backup-first installation**

Resolve the real interpreter with `sys.executable`, generate the relative launcher, and implement exact per-harness adapters. `--only` is required for a real write; an invocation without it prints the staged plan and performs no configuration write. Preserve every unrelated entry byte-for-byte where the format allows.

- [x] **Step 4: Run all private tests**

Run: `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_board.py" -v` and `PYTHONDONTWRITEBYTECODE=1 python3 "$BOARD/test_installer.py" -v`
Expected: all tests PASS; no test writes to the real home directory.

- [x] **Step 5: Record the installer evidence**

Save outputs under `.agent-board/test-results/task-5-*.txt` and update private `INTEGRATION.md` with supported install versus unverified live status.

### Task 6: Repository rules, private board initialization and automated verification

**Files:**
- Modify: `.gitignore`
- Modify: `docs/decisions/0029-local-multi-harness-coordination.md`
- Modify: `docs/decisions/0029-local-multi-harness-coordination.zh-CN.md`
- Modify in main worktree (private): `AGENTS.md`, `CLAUDE.md`, `GHPaths_项目蓝图.md`, `engineering-log/2026.11.13.md`, `.git/info/exclude`
- Create in main worktree (private): `.agent-board/README.md`, `.agent-board/state.json`, `.agent-board/BOARD.md`

**Interfaces:**
- Consumes: all Task 1–5 interfaces.
- Produces: one initialized main-tree board and project rules for list-before-work, claim-before-write, heartbeat, pause/handoff, finish-with-evidence and safe worktree cleanup.

- [x] **Step 1: Add failing repository privacy assertions**

Add a private test that asserts `.agent-board/` and private documents are ignored, tracked files contain no board state, `AGENTS.md` and `CLAUDE.md` are byte-identical, and the ADR no longer says `Proposed`/`提议` after acceptance.

- [x] **Step 2: Apply tracked and private documentation changes**

Add `.agent-board/` to `.gitignore` and the shared exclude file. Mark ADR-0029 `Accepted`/`已接受`. Document the three-record division, lifecycle, resource names, staged hook truthfulness and worktree rules in AGENTS/CLAUDE and the blueprint; log only actual completed work and evidence in today's engineering log.

- [x] **Step 3: Initialize and dogfood the main board**

Run `python3 "$BOARD/board.py" init`, then `list` and `doctor`. Claim this implementation as `task:local-agent-board` with its real scopes and worktree, and verify a second conflicting claim is denied. Finish only after all background writers have stopped.

- [x] **Step 4: Run private suites and repository checks**

Run both private test suites, `python3 "$BOARD/board.py" doctor`, `git check-ignore -v .agent-board/state.json`, and `npm run typecheck` in `GHPATHS_WORK`. If `node_modules` is absent, clone the existing main-tree directory with macOS `cp -c -R`; do not install dependencies.
Expected: all private tests PASS, doctor is READY for the core board, ignore rules match, and typecheck exits 0.

- [x] **Step 5: Commit allowed tracked files**

```bash
git add .gitignore docs/decisions/0029-local-multi-harness-coordination.md docs/decisions/0029-local-multi-harness-coordination.zh-CN.md docs/superpowers/plans/2026-11-13-local-agent-board.md
git commit -m "docs: adopt local agent board workflow"
```

### Task 7: Real-session Kimi activation, then remaining harnesses

**Files:**
- Modify outside Git only: GHPaths-owned entries in the current user's supported harness configuration
- Create privately: `.agent-board/integration/*`, `.agent-board/backups/*`, `.agent-board/test-results/task-7-*`
- Modify privately: `.agent-board/INTEGRATION.md`, `engineering-log/2026.11.13.md`

**Interfaces:**
- Consumes: Task 5 installer and Task 4 native protocols.
- Produces: per-harness verified/blocked evidence; no unsupported claim of live activation.

- [x] **Step 1: Dry-run and install Kimi only**

Run `python3 "$BOARD/install_integrations.py" --dry-run --only kimi`, inspect the exact diff, then run with `--only kimi`. Confirm the backup manifest and hook target exist; do not alter PathBlender entries.

- [x] **Step 2: Verify Kimi in a real newly loaded CLI session**

Use the installed Kimi CLI's actual noninteractive or interactive invocation to start a newly loaded GHPaths session. Verify owner context injection, denied unclaimed edit, allowed claimed edit, pause/resume and outside-project passthrough. A direct hook subprocess or `doctor` alone does not satisfy this step.

- [x] **Step 3: Exercise relocation and failure recovery**

Copy a fixture repository and board to another temporary path, point a newly loaded real Kimi CLI process at it through an isolated temporary config home, and verify context plus deny/allow behavior there; never rename the main repository. Corrupt a second fixture state and verify denial without reset. Restore only fixture data, never hand-edit the live `state.json`.

- [x] **Step 4: Enable each remaining harness sequentially**

For ChatGPT, ZCode and DeepSeek, run the corresponding `--only` install, reload/start the real client, and repeat context, deny, allow and foreign-repository checks before enabling the next. If a client cannot be driven or reloaded, leave it unenabled and record the exact blocker in `INTEGRATION.md`; do not claim full activation.

- [x] **Step 5: Run final verification and synchronize the record**

Run both private suites, core doctor, privacy checks and `npm run typecheck`; update `INTEGRATION.md` and the engineering log with separate implementation, automated-test and each live-client result. Review `git status` in both worktrees and confirm no private file is staged.

- [x] **Step 6: Commit final tracked documentation if it changed after Task 6**

```bash
git add .gitignore docs/decisions/0029-local-multi-harness-coordination.md docs/decisions/0029-local-multi-harness-coordination.zh-CN.md docs/superpowers/plans/2026-11-13-local-agent-board.md
git commit -m "docs: record agent board verification boundaries"
```

## Completion Contract

The implementation portion is complete when the private board, lifecycle, routing, diagnostics and installer pass their suites, the main-tree board is initialized, privacy rules hold, repository typecheck passes, and the tracked changes are committed on `feat/local-agent-board`. Full multi-harness activation is complete only when every target client has real-session evidence; any client that cannot be reloaded or driven remains explicitly disabled and is reported as an external verification blocker, never as done.

### Execution outcome (2026-11-13/14)

Implementation delivery is complete per the contract above: board 69 + installer 16 + privacy 5 tests pass, doctor is READY, repository typecheck passes, and tracked changes are committed on `feat/local-agent-board`. Full multi-harness activation is **not** complete and is not claimed:

- **Kimi** — real-session verified (context injection, unclaimed-edit denial, claimed-edit allow, pause/resume retention, outside-project passthrough, relocation fixture, corrupt-state fail-closed without reset).
- **ChatGPT (codex engine)** — real-session verified; `integration/chatgpt.json` carries `daily_use_gated: true` until the user completes the one-time codex hook-trust approval in the app (doctor renders the caveat; verification evidence unchanged).
- **ZCode** — real-session verified via the relaunched desktop app (headless CLI blocked by a pre-existing, unrelated provider-config gap).
- **DeepSeek** — attempted with real app sessions; hooks never activated because the required bridge plugin (`@deepseek-ai/dsh-hooks-claude-code`) is not shipped with the app and activating it needs an online plugin install that was not authorized. Install was rolled back from backups; it remains explicitly `not-installed` with the blocker and unblock path recorded in `.agent-board/INTEGRATION.md`.
