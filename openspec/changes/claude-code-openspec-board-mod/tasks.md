# Tasks

## 1. Plugin scaffold

- [x] 1.1 Create `.claude-plugin/plugin.json` (name, version, description, author) and `hooks/hooks.json` with `{ "modules": ["./src/register.ts"] }`, plus an empty `register(on)` export; verify `claude plugin validate` passes
- [x] 1.2 Register the `/board` command in a single `session.start` hook and open an empty pane from `command.run`; verify with `$.ui.mount` in a `.test.ts` that `/board` opens a pane titled "OpenSpec board", and run `claude plugin test`

## 2. Column mapping (specs: openspec-board)

- [x] 2.1 Implement the pure `columnFor({ artifacts, completedTasks, totalTasks, schemaName, archived, applyRunning })` in `src/columns.ts` returning Propose, Ready to apply, Apply, Review, Archived or unsupported; verify unit tests cover each column scenario in the specs, all-artifacts-done with zero tasks, a non-`spec-driven` schema, and all complete being Review
- [x] 2.2 Implement `src/openspec.ts` that runs `openspec list --json`, `openspec status --change <name> --json` per change and `openspec list --archived --json` through `$.process.run` with the change name as one argv element, and returns board data; verify with mocked process results that it parses the fields used, treats a non-zero exit code as an error, and reports "OpenSpec not available" when the binary is missing

## 3. Board pane (specs: openspec-board)

- [x] 3.1 Render the columns and cards (name, artifacts done out of 4 in Propose, tasks x/y in Apply and Review, unsupported marker with schema name, empty-board message) from board data; verify with `$.ui.mount` and `find` that two changes show two cards in the right columns
- [x] 3.2 Add the archived toggle (Archived shows the 5 newest by default, the toggle shows all); verify with `press` that the column shows 5 of 7 archived changes and all 7 after the toggle
- [x] 3.3 Refresh with `$.clock.every` and on main-session `turn.complete`, skipping CLI calls while the pane is closed and redrawing only when the computed board changes; verify with `mock.clock` that a completed task moves the card within the refresh interval and that no CLI call runs while closed
- [ ] 3.4 Document installing the plugin and opening `/board`, the minimum Claude Code version (v2.1.304) and how cards move (ask the agent) in `README.md`; verify by skimming the README against the read-only behavior and by following the documented install and `/board` steps in a real Claude Code session on a project with at least one change

## 5. Running indications from the conversation (specs: activity-tracking)

- [x] 5.1 Add pure helpers in `src/detect.ts`: `changeFromSkillText(text, knownNames)` (reads the final `ARGUMENTS: <name>` line, returns the name only if it is a known change) and `changeFromSpawnPrompt(prompt, knownNames)` (requires `openspec-apply-change` and a known name as a whole word); verify unit tests cover a matching name, an unknown name, no ARGUMENTS line, a name only appearing in the skill body examples (no match), a name that is a prefix of another name, and a spawn prompt without the skill name
- [x] 5.2 Register `skill.prompt` hooks for the apply, propose, update-change, sync-specs and archive-change skills and an `agent.spawn` hook that call `next(e)` unchanged and create a running marker (one per change, labeled with the phase, executor main or subagent) for the detected change; verify with `$.ui.mount` that each skill marks only the named card without moving its column, an apply on a Ready to apply card is drawn in Apply, a second event does not create a second marker, a marker on a Review card does not move it, and events with no or unknown change mark nothing
- [x] 5.3 Clear a marker when the derived state changes or the change disappears, show "no progress yet" after a main-session `turn.complete` or aborted turn with unchanged state (a subagent turn does not count), and return a Ready to apply card from Apply after "no progress yet"; verify with `$.ui.mount` and the test store that each case is shown

## 6. Running apply shows in Apply (specs: openspec-board, activity-tracking)

- [x] 6.1 Add an `applyRunning` input to `columnFor` (true only for a running apply marker, not for "no progress yet") that maps Ready to apply to Apply; verify unit tests cover running at 0 tasks (Apply), not running (Ready to apply), and that Propose, Review, Archived and unsupported are unaffected
- [x] 6.2 Verify in the pane with `$.ui.mount` that a Ready to apply card with a running apply marker is drawn in Apply with 0/N and the running indication, stays across refreshes, and returns to Ready to apply after "no progress yet"

## 7. Board styling (specs: openspec-board)

- [x] 7.1 Add a pure `bar(done, total, width)` in `src/style.ts` returning filled and empty cells (empty for zero total, never wider than `width`, rounded so partial progress is never shown as full or empty), and a `PHASE_COLOR` map with basic ANSI names (Propose blue, Ready to apply cyan, Apply yellow, Review magenta, Archived gray); verify unit tests cover 0/8, 3/8, 8/8, a zero total, a `done` above `total`, and every column having a color
- [x] 7.2 Use them in the pane: colored column header (always with the phase name and count as text) and card border per phase, the bar next to the `x/y` text on cards that have tasks, and a "needs review: ask the agent for changes or to archive" line on Review cards; verify with `$.ui.mount` that a 3/8 card shows the bar and "3/8", a Review card shows "needs review", headers still contain the phase names
- [ ] 7.3 Check the look in a real terminal (dark and, if available, light) for readability and in the narrow stacked layout; record anything hard to read

## 8. Make the board read-only (specs: openspec-board)

- [x] 8.1 Remove every phase-action button, the executor picker, the Request changes form and every confirm view from `src/register.ts`; delete `src/dispatch.ts` and `src/dispatch.test.ts`, all `$.prompt.submit` use, the board-initiated dispatch and approve modes, `request()`, the "refused" marker status and the Review-request running override (the apply override stays)
- [x] 8.2 Remove the "Initialize OpenSpec here" button, its confirm view, `runInit` and `INIT_ARGV`; with no OpenSpec root keep the distinct no-root result and show the CLI message plus the hint "Ask the agent to run `openspec init`." with no button
- [x] 8.3 Remove the tests of the removed UI (dispatch, executor picker, request changes, approve button, init) and keep or adapt the tests of what remains; add a test that the pane exposes no Button other than the archived toggle and refresh (none for phase or initialize) in the board and no-root views; verify with `claude plugin test` and `openspec validate claude-code-openspec-board-mod --strict`
- [x] 8.4 Rewrite `README.md` for the read-only board: no dispatch or initialize buttons, how cards move (ask the agent), detection limits, styling, and the security note (the mod now writes only to its own store)

## 11. Document view (specs: openspec-board)

- [x] 11.1 Add pure helpers in `src/docs.ts`: `insideRoot(root, path)` (normalizes `..`, accepts only whole-segment descendants) and `docTabs(status)` (Tasks, Proposal, Design, then spec files labeled by capability folder, existing files inside `changeRoot` only); verify unit tests in `src/docs.test.ts` cover `..` traversal, a sibling folder with the same name prefix, a relative path, a proposal-only change and missing fields
- [x] 11.2 Load documents: `loadTabs` runs `openspec status --change <name> --json` and `readDoc` calls `$.fs.read`, turning a failure into error text; verify with the testkit (fake `fs.read`) that tabs follow the status paths and that an unreadable file gives error text
- [x] 11.3 Detail view in `src/register.ts`: cards (and unsupported entries) are buttons, the same pane switches to Back, name, tabs and a scrolling `Markdown` body, and a refresh re-reads the selected file and keeps the tab; verify with mount tests in `src/detail.test.ts`: click opens Tasks first, tab switch, Back, only existing files get tabs, archived and unsupported show the message without reading, an error body, a refresh keeps the tab and shows a ticked task
- [x] 11.4 Update the read-only pane test to allow the card, tab and Back buttons and still assert no phase or initialize control and no CLI call but `list` and `status`; verify with `claude plugin test`
- [x] 11.5 Add a "Viewing a change" section to `README.md`; verify by reading it against the behavior
- [ ] 11.6 Real session: open a card in a real terminal and in the desktop app; verify markdown renders, a long document scrolls, and tabs and Back work

## 9. Real-session checks (read-only flow)

- [ ] 9.1 Apply by conversation: ask the main agent to apply a Ready to apply change, then ask it to delegate one to a subagent; verify the card moves to Apply and shows running each time, and shows "no progress yet" if nothing is ticked after the turn
- [ ] 9.2 Propose by conversation: ask the main agent to propose a new change; verify the card shows running for Propose while its column follows the files
- [ ] 9.3 Review and archive by conversation: tick the last task of a change in a real session; verify the card shows in Review with "needs review: ask the agent for changes or to archive"; then ask the agent to archive it and verify the card moves to Archived with no special tool or permission prompt (the running archive marker clears)
- [ ] 9.4 Read-only pane: open `/board` in a real session on a project with changes in several columns and with no OpenSpec root; verify the pane shows no phase or initialize button, only the archived toggle and Refresh, and the no-root view shows the hint
- [ ] 9.6 Archived list: in a project with more than 5 archived changes, verify Archived shows the 5 newest by default and "Show all archived" lists them all
- [ ] 9.5 Walk one change through the board by asking the agent at each step (propose, apply, Review, archive); verify each column transition matches the specs without any manual refresh

## 13. Remove Done and approval (specs: openspec-board, activity-tracking)

- [x] 13.1 Remove the Done column, the `approval` input of `columnFor`, `recordApproval`, the `approvals` store reads, the `board_approve` tool with its `$.tool.register`, and the `tool.check` and `tool.run` hooks; verify with `claude plugin test` that `columnFor` has no Done (all complete is Review regardless of anything, an added task returns Apply) and that registering exposes no tool (a test fails when a `$.tool.register` call is added)
- [x] 13.2 Archived shows the 5 most recent archived changes by default (names sorted descending, strings or objects accepted) and the toggle reads "Show all archived" / "Show recent archived"; verify with tests that 7 archived changes show 5 newest and the toggle shows 7, in `src/openspec.test.ts` and `src/board.test.ts`
- [x] 13.3 Reword the Review card line to "needs review: ask the agent for changes or to archive", label the sync and archive markers Sync and Archive, drop Done from `PHASE_COLOR`, delete the approval tests; verify with `claude plugin test`
- [x] 13.4 Update `README.md` (columns, how cards move, no approval section) and bump `.claude-plugin/plugin.json` to 0.3.0; verify by reading the README against the behavior
- [x] 13.5 Update the proposal, both specs, design and tasks to match; verify `openspec validate claude-code-openspec-board-mod --strict`

## 10. Final checks

- [x] 10.1 Run `claude plugin test` and `openspec validate claude-code-openspec-board-mod --strict`; verify both pass

## 12. Fix apply detection (specs: activity-tracking)

- [x] 12.1 `changeFromSpawnPrompt` picks the known name nearest the first `openspec-apply-change` (tie gives null); verify unit tests in `src/detect.test.ts` with anonymized real prompts: two names, target later in the text, a tie, a non-change
- [x] 12.2 The `skill.prompt` and `agent.spawn` hooks pass the event on at once and mark in the background, loading names on demand when the pane was never opened or the change is new; `markExternal` replaces a non-running marker and keeps a running one; verify with mount tests in `src/activity.test.ts` (two names, pane never opened, new change, stale marker replaced, running kept)
- [x] 12.3 Update the activity-tracking spec, the detection decision and the README; verify `claude plugin test` and `openspec validate claude-code-openspec-board-mod --strict`
- [ ] 12.4 Real session: in one turn spawn two subagents that each name the other's change; verify both cards show Apply and running, with the board open and with it closed

## Workflow follow-up

- Archive the change after review, syncing the two delta specs into `openspec/specs/`.
- Verify the archived result.
