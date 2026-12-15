# Tasks

## 1. Plugin scaffold

- [x] 1.1 Create `.claude-plugin/plugin.json` (name, version, description, author) and `hooks/hooks.json` with `{ "modules": ["./src/register.ts"] }`, plus an empty `register(on)` export; verify `claude plugin validate` passes
- [x] 1.2 Register the `/board` command in a single `session.start` hook and open an empty pane from `command.run`; verify with `$.ui.mount` in a `.test.ts` that `/board` opens a pane titled "OpenSpec board", and run `claude plugin test`

## 2. Column mapping (specs: openspec-board)

- [x] 2.1 Implement the pure `columnFor({ artifacts, completedTasks, totalTasks, schemaName, archived, approval })` in `src/columns.ts` returning Propose, Ready to apply, Apply, Review, Done, Archived or unsupported, where `approval` holds the task counts recorded at approval or none; verify unit tests cover each column scenario in the specs, all-artifacts-done with zero tasks, a non-`spec-driven` schema, approved with matching counts (Done), approved with a changed total (not Done), and all complete with no approval (Review)
- [x] 2.2 Implement `src/openspec.ts` that runs `openspec list --json`, `openspec status --change <name> --json` per change and `openspec list --archived --json` through `$.process.run` with the change name as one argv element, and returns board data; verify with mocked process results that it parses the fields used, treats a non-zero exit code as an error, and reports "OpenSpec not available" when the binary is missing

## 3. Board pane (specs: openspec-board)

- [x] 3.1 Render the columns and cards (name, artifacts done out of 4 in Propose, tasks x/y in Apply and Review, unsupported marker with schema name, empty-board message) from board data; verify with `$.ui.mount` and `find` that two changes show two cards in the right columns
- [x] 3.2 Add the Archived toggle (hidden by default); verify with `press` that archived cards appear only after the toggle
- [x] 3.3 Refresh with `$.clock.every` and on main-session `turn.complete`, skipping CLI calls while the pane is closed and redrawing only when the computed board changes; verify with `mock.clock` that a completed task moves the card within the refresh interval and that no CLI call runs while closed
- [ ] 3.4 Document installing the plugin and opening `/board`, the minimum Claude Code version (v2.1.304), and the security note that mods are unsandboxed, in `README.md`; verify the documented install and `/board` steps work in a real Claude Code session on a project with at least one change

## 4. Phase dispatch (specs: phase-dispatch)

- [x] 4.1 Implement the pure `dispatchText({ change, phase, executor, feedback })` in `src/dispatch.ts` mapping Propose, Ready to apply, Apply, Review (request changes) and Done to the matching OpenSpec skills, with main-agent and subagent wording and the feedback included for Review; verify unit tests for every column and both executors, that the Review text asks for new unchecked tasks in the tasks file and then applying them, and that Archived has no action
- [x] 4.2 Add the per-card phase button and the executor picker (a `Select` with "Main agent" and "Subagent" plus a confirm `Button` and a cancel `Button`) showing the change and phase; verify with `select` and `press` that cancelling dispatches nothing and the card is unchanged
- [x] 4.3 On confirm call `$.prompt.submit({ text })` without awaiting it in the handler, record a marker in `$.store`, and show phase, executor and a running indication on the card; verify with `mock.session` that the expected prompt text is submitted and the marker is shown
- [x] 4.4 Enforce one active dispatch per change; verify that a second request on a card with a marker is refused with a message and submits nothing
- [x] 4.5 Clear the marker when the derived state changes; mark the card "no progress yet" after a main-session `turn.complete` or aborted turn with unchanged state, and show a refusal with its reason when `$.prompt.submit` resolves to `{ drop }`; verify with `mock.store` and a stubbed submit that each case is shown and the user can dispatch again
- [x] 4.6 Add the Approve action on Review cards with a confirm line showing the change name and task count, storing `{change, completedTasks, totalTasks, approvedAt}` in `$.store` and writing no OpenSpec file; verify with `mock.store` that confirming moves the card to Done, cancelling changes nothing, an added task makes the approval stale, and a cleared store returns the card to Review
- [x] 4.7 Add Request changes on Review cards: a feedback `Input`, the executor picker and confirm, refusing empty feedback, dispatching through the same path as 4.3; verify with `$.ui.mount` that empty feedback dispatches nothing and that a confirmed request submits text containing the feedback, the change name and the executor wording
- [ ] 4.8 Document dispatch, the executor choice, review and approval (including that approvals are per machine) and the meaning of "no progress yet" in `README.md`; verify by doing one real Propose dispatch to the main agent, one apply dispatch to a subagent, and one Request changes on a test change, and checking the card behavior matches the README

## 5. Integration check

- [ ] 5.1 Walk one change through the whole board on a scratch project (new change in Propose, all artifacts to Ready to apply, tasks to Apply and Review, a Request changes that adds a task and returns it to Apply, then approval to Done, then archived and shown with the toggle); verify each column transition matches the specs without any manual refresh and record whether the agent actually added tasks from the feedback
- [x] 5.2 Run `claude plugin test` and `openspec validate claude-code-openspec-board-mod --strict`; verify both pass

## 6. Initialize from the no-root view (specs: openspec-board)

- [x] 6.1 Make the loader return a distinct no-root result (carrying the CLI's message and fix) when `openspec list --json` exits non-zero with status code `no_openspec_root`, and add `runInit($)` in `src/openspec.ts` that runs `['openspec','init','--tools','claude','--scope','project','--no-animation']` through `$.process.run`, throwing the command's error output on a non-zero exit; verify unit tests cover the no-root result, a missing binary (not no-root), init success, and init failure
- [x] 6.2 Show an "Initialize OpenSpec here" button with the no-root message (not when the binary is missing), a confirm view with the working directory, the exact command, Confirm and Cancel, then run `runInit`, refresh, and show failures with the output; verify with `$.ui.mount` that cancel runs nothing, confirm runs the exact argv once, success shows the empty board, failure shows the error and keeps the button, and no button appears when the binary is missing
- [x] 6.3 Document the initialize action, what it creates, and the flags in `README.md`; verify by running it in an empty folder in a real Claude Code session and checking `openspec/` and the board match the README

## 7. Running apply shows in Apply (specs: openspec-board, phase-dispatch)

- [x] 7.1 Add an `applyRunning` input to `columnFor` (true only for a running apply marker, not for "no progress yet" or refused markers) that maps Ready to apply to Apply, and pass it from the pane for the card's marker; verify unit tests cover running at 0 tasks (Apply), a marker that ended without progress (Ready to apply), a refused dispatch (Ready to apply), and that no other column is affected
- [ ] 7.2 Verify in the pane with `$.ui.mount` and `mock.store` that a Ready to apply card with a running apply marker is drawn in Apply with 0/N and the running indication, and returns to Ready to apply after "no progress yet"; verify in a real session that dispatching apply on a Ready to apply change moves its card to Apply immediately

## 8. Detect applies started by conversation (specs: phase-dispatch)

- [x] 8.1 Add pure helpers in `src/detect.ts`: `changeFromSkillText(text, knownNames)` (reads the final `ARGUMENTS: <name>` line, returns the name only if it is a known change) and `changeFromSpawnPrompt(prompt, knownNames)` (requires `openspec-apply-change` and a known name as a whole word); verify unit tests cover a matching name, an unknown name, no ARGUMENTS line, a name only appearing in the skill body examples (no match), a name that is a prefix of another name, and a spawn prompt without the skill name
- [x] 8.2 Register `on('skill.prompt', { skill: 'openspec-apply-change' })` and `on('agent.spawn')` hooks that call `next(e)` unchanged and create a running Apply marker (executor main or subagent, `begun: true`) for the detected change unless it already has a marker; verify with `$.ui.mount` and the test API that firing each event marks the right card (and a Ready to apply card is drawn in Apply), a second event does not create a second marker, a board-dispatched marker is kept, and events with no or unknown change mark nothing
- [ ] 8.3 Document the detection and its limits (no change named, apply only) in `README.md`; verify in a real session by typing "apply browse-dogs-ui using the apply skill" to the main agent and then asking it to delegate an apply to a subagent, and checking the card moves to Apply and shows running each time

## 9. Request changes tracks its work (specs: phase-dispatch, openspec-board)

- [x] 9.1 Reword the Review text in `dispatchText` so the agent adds the feedback as new unchecked tasks to the tasks file before changing any code, ticks each task as it finishes, and is told the board tracks progress only through the tasks file; verify the unit test asserts those three instructions appear in the Review text for both executors
- [x] 9.2 Show a running Review request in Apply: generalize the running flag given to `columnFor` so a Review card with a running request-changes marker is drawn in Apply with the running indication, and returns to Review with "no progress yet" when it ends without new tasks, using the files-only signature for the marker; verify with `$.ui.mount` and `mock.store` that the card is in Apply while running, stays across refreshes, returns to Review after a main-session `turn.complete` with unchanged state, and that no other column is affected
- [ ] 9.3 Mention the stricter Request changes behavior in `README.md`; verify in a real session by requesting a small change on a Review card with the main agent and checking the card moves to Apply and a task was added (record whether the main agent now adds it)

## 10. Other phases by conversation (specs: phase-dispatch)

- [x] 10.1 Extend the detection of task 8 to `openspec-propose`, `openspec-update-change`, `openspec-sync-specs` and `openspec-archive-change` (same `ARGUMENTS:` rule and known-name check), creating a running marker labeled with the skill's phase that never changes the column; verify unit and mount tests that each skill marks only the named card, a card's column is unchanged, an unknown or missing name marks nothing, and an existing marker is kept
- [ ] 10.2 Document it in `README.md`; verify in a real session by asking the main agent to propose a new change and checking the card shows running for Propose while its column follows the files

## 11. Approval tool for the agent (specs: phase-dispatch)

- [x] 11.1 Check in `.claude-plugin/types/claude-code/index.d.ts` how `$.tool.register` is declared (name, description, input schema, handler result) and whether a tool handler can open the pane or draw; record the finding in a code comment where the tool is registered; verify the finding is stated in the task note you tick
- [x] 11.2 Register the approval tool (`board_approve`, input `{ change }`) that returns an error result when the card is not in Review or does not exist, otherwise shows the same approval confirm view as the Approve button (opening the pane if closed, or falling back to a toast and a pending flag on the card), returns "waiting for the user to confirm in the board" and records nothing; verify with the test API that a Review card shows the confirm view, nothing is stored until Confirm is pressed, Cancel stores nothing, and a non-Review or unknown change returns an error
- [ ] 11.3 Document the approval tool in `README.md` (see group 12 for the final behavior: Claude Code's permission prompt, no board confirm); verify as in task 12.2

## 12. Approval tool records after the permission prompt (specs: phase-dispatch; supersedes the confirm view of 11.2)

- [x] 12.1 Move the approval write into one shared function used by both the Approve button's Confirm and the tool; change the tool handler to record the approval directly (error result for an unknown or non-Review change, otherwise record with the current task counts, refresh, and return "approved <change>"), and register a `tool.check` hook for the tool that returns `{ decision: 'ask', reason: 'Approve <change> on the board?' }` on every call; verify with the test API that the hook returns ask for a Review change, an allowed call records the approval and the card is in Done, a denied call (the handler not run) records nothing, a non-Review or unknown change returns an error and records nothing, and the board's Approve button still shows its confirm view and records only on Confirm; update the tests of 11.2 that expected the confirm view
- [ ] 12.2 Update `README.md` (the tool approves after Claude Code's permission prompt, the board button keeps its confirm view, do not allow-list the tool, and the permission-mode caveat from design decision 17); verify in a real session by telling the main agent to approve a Review change, checking that a permission prompt names the change, that denying it leaves the card in Review, and that allowing it moves the card to Done; also check whether a permissive mode or an "always allow" rule skips the prompt and record the answer in the README

## Workflow follow-up

- Archive the change after review, syncing the two delta specs into `openspec/specs/`.
- Verify the archived result.
