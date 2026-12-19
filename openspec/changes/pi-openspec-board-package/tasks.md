# Tasks

## 1. Verify pi's real types (before any code)

- [x] 1.1 Read the installed pi (`~/.pi/agent/install/releases/<version>/node_modules/@earendil-works/pi-coding-agent` and `pi-tui`), read only and without running anything; read the `.d.ts` for `ExtensionAPI`, `ctx.ui` (`setWidget`, `setStatus`, `custom`), `hasUI`, `mode`, `exec`, `events`, the `input`, `tool_call`, `session_start`, `session_shutdown`, `agent_end` and `turn_end` event types, and the `Markdown`, `Text`, `Box`, `Container` components and key matching; verify by writing the real signatures into design.md (Context and Open Questions) and marking each UNVERIFIED item confirmed or corrected
- [x] 1.2 Do the same for `@tintinweb/pi-subagents` (tool `Agent` parameters and the `subagents:*` payloads, and whether `description` is in the finish events); verify by recording the result in design.md and adjusting the `pi-activity-tracking` spec if the names differ

## 2. Core refactor (specs: openspec-board of change claude-code-openspec-board-mod, behavior unchanged)

- [x] 2.1 Change `src/openspec.ts` and `src/docs.ts` to take injected `run(argv)` and `readFile(path)` instead of `$`, keeping every error rule (missing binary, non-zero exit, JSON error with no-root, non-JSON output, unreadable file); verify with unit tests using fake `run` and `readFile` that the same inputs give the same outputs as before
- [x] 2.2 Update `src/register.ts`, `src/testkit.ts` and the existing tests to pass adapters over `$.process.run` and `$.fs.read`; verify all 61 Claude tests pass unchanged in assertion and `claude plugin test` is green
- [x] 2.3 Add tests that a change name with shell characters reaches `run` as one argv element and that the `insideRoot` cases (`../`, prefix sibling, relative path) are rejected through the new `readFile` path

## 3. Root package manifest

- [x] 3.1 Add a minimal root `package.json` (`name`, `private: true`, `pi: { extensions: ["./pi/extension.ts"] }`, no dependencies or scripts); verify how bun resolves tests here and that `claude plugin test .` and `claude plugin validate .` still pass with it present
- [x] 3.2 Add `pi/extension.ts` with a default export `(pi) => void` that registers the `/board` command only; verify with a fake `pi` (a fuller stub arrives in task 7) that it registers one command and no tool

## 4. Pi widget (specs: pi-board)

- [x] 4.1 Add a pure `widgetLine(cards, state)` returning `Apply 2 · Review 1` style text (empty columns omitted, plain text, empty-board, no-root hint and error variants); verify unit tests cover each variant and that the text has no color codes
- [x] 4.2 Wire the widget with `ctx.ui.setWidget` placement belowEditor, refreshed on `agent_end`, `turn_end` and a slow interval started in `session_start` and cleared in `session_shutdown`, only when `ctx.hasUI` (component factories and overlays only when `ctx.mode === "tui"`); verify with the stub that a turn end redraws, shutdown clears the timer and a no-UI session draws nothing and does not throw

## 5. Card list and document view (specs: pi-board; the list was first an overlay, replaced by a panel in group 10)

- [x] 5.1 Show the cards by column with name, `x/y`, bar, "needs review" line, unsupported marker and the archived toggle, polling only while open (first built as a keyboard-driven `ctx.ui.custom` overlay; now the panel of 10.1); verify with the stub that rendered lines show two cards in the right columns and 5 of 7 archived then all 7 (done again for the panel in 10.2)
- [x] 5.2 Add the document view: tabs Tasks, Proposal, Design, one per spec (paths from `status --json` through `insideRoot` only), body rendered as markdown (plain wrapped text if the `Markdown` component is unavailable, noted as a `shortcut:`), archived and unsupported messages, error text on a failed read, selected tab kept across refresh; verify with the stub and fake `readFile` for tab order, only existing files, no read of outside paths, and the error body
- [x] 5.3 Verify with the stub that the board exposes no key or action that changes a change and that no tool is registered

## 6. Activity detection (specs: pi-activity-tracking)

- [x] 6.1 Add a pure `changeFromInput(text, knownNames)` for `/skill:openspec-*` input with the final token as the change name; verify unit tests cover each skill name, an unknown name, no argument, a mid-sentence mention, and a name that is a prefix of another
- [x] 6.2 Register `input` (observe only), `tool_call` for `Agent` (reusing `changeFromSpawnPrompt`) and `pi.events` listeners for `subagents:started`, `subagents:completed` and `subagents:failed`, creating and ending markers as in `activity-tracking` and matching finish to spawn by `description`; verify with the stub firing fake events that each case in the spec shows (apply override to Apply, other phases only a running line, one marker per change, failed gives "no progress yet", no matching event gives "no progress yet" after `agent_end`)
- [x] 6.3 Verify with the stub that a `subagent` tool call (nicobailon) and a run without the subagent package mark nothing and throw nothing, and that markers clear at `session_start`

## 7. Stubs and tests

- [x] 7.1 Write the `ExtensionAPI`/`ctx.ui` stub from the real types of task 1: it records `registerCommand`, `on`, `events.on`, `setWidget`, `setStatus` and `custom`, renders components to strings, and can fire `input`, `tool_call`, `subagents:*`, `session_start`, `session_shutdown`, `turn_end` and `agent_end`; verify a smoke test loads `pi/extension.ts` against it
- [x] 7.2 Run the whole suite (the 61 Claude tests plus the new core and pi tests) and `openspec validate pi-openspec-board-package --strict`; verify all green

## 8. README

- [x] 8.1 Add a pi section to `README.md`: install with `pi install git:github.com/ryuugamineraito/openspec-kanbanboard` and `pi -e ./pi/extension.ts`, the widget and `/board`, read-only and how cards move (ask the agent), `spec-driven` only, security note (extensions are not sandboxed; read-only CLI calls only; project-scoped install needs trust); verify by reading it against the specs
- [x] 8.2 Add the optional companion note: `pi install npm:@tintinweb/pi-subagents`, pi >= 1.1.0, works without it, detection depends on its `Agent` tool and `subagents:*` event names which may change, `nicobailon/pi-subagents` not supported; verify by reading it against `pi-activity-tracking`

## 9. Real-session checks (run with the installed pi 1.10.0 via tmux, rpc and print mode where possible)

- [ ] 9.1 Widget look: in a real pi session with changes in several columns, check the widget under the editor reads correctly and updates after a turn (NOT ticked: text and updates seen in tmux (`Ready to apply 2 · Apply 1 · Review 1`, then `Ready to apply 1 · Apply 2 · Review 1` while a run was active), readability on the user's terminal needs a human eye)
- [x] 9.2 First overlay (list and documents; the list part is superseded by 10.7): run `/board`; verify cards, bars, markdown rendering and scrolling of a long document, tab switching, the archived toggle (observed in tmux (pi 1.10.0): cards by column with bars `.......... 0/13`, document tabs `[Tasks]  Proposal  Design  frontend-shell ...`, markdown body, PageDown to the end of a 60-section design, `a` showed `Archived (6)`; ANSI styling of markdown not eyeballed)
- [x] 9.3 Keys (of the old list overlay, superseded by 10.7 and 10.11): verify Esc closes (document view first, then overlay) and the other keys work with pi's keybindings (observed in tmux: Up/Down, Enter, Left/Right, PageDown, `a`, Esc (document -> list -> overlay closed))
- [ ] 9.4 Install: run `pi install git:github.com/ryuugamineraito/openspec-kanbanboard` and `pi -e ./pi/extension.ts`; verify `/board` is available and the Claude plugin still works from the same repo (NOT ticked: `pi -e ./pi/extension.ts` works (`/board` listed by get_commands) but `pi install` was deliberately not run; Claude plugin tests pass from the same repo)
- [x] 9.5 Typed skill: submit `/skill:openspec-apply-change <name>` on a Ready to apply change; verify the card shows running in Apply, and other skills show a running line without moving (observed: `/skill:openspec-apply-change zero-b` showed `Apply (2)` and `running: Apply by main agent`; after Esc abort it showed `no progress yet (Apply, main agent)` back in Ready to apply; other phases were stub-tested only)
- [x] 9.6 Subagent apply: with `@tintinweb/pi-subagents` installed, ask the agent to delegate an apply; verify the card shows Apply with running by subagent, and that completed and failed events end the running state (observed with tintinweb 0.27: `Agent` call -> `running: Apply by subagent` in Apply, then `no progress yet (Apply, subagent)` after `subagents:completed`; order input, tool_call, subagents:started, subagents:completed, agent_end; `subagents:failed` only stub-tested)
- [ ] 9.7 Description matching: run two subagents and check finish events match the right marker, and the "no progress yet" fallback when they do not (NOT ticked: only sequential spawns with different descriptions were run for real; matching of parallel spawns and the fallback are stub-tested)
- [ ] 9.8 `/reload`: reload extensions mid-session; verify no duplicate widget, timer or command (NOT ticked: after `/reload` one widget line and a working `/board` (no duplicate command error); timers across reload not observable from outside)
- [x] 9.9 Print mode: run pi in print/JSON mode with the extension installed; verify no crash and no widget (observed: `pi -p` printed `ok` exit 0 with the extension; rpc mode gave setWidget (belowEditor) and `/board` notify without error; no widget in print mode)
- [ ] 9.10 Timing: verify the widget and overlay refresh on agent_end and the intervals, and that timers stop at shutdown (NOT ticked: agent_end refresh seen (marker went to no progress yet); the 3 s and 30 s intervals were not timed in a real session; pi exited cleanly on Ctrl+D with timers active)

## 10. Panel instead of list overlay (specs: pi-board; design decision 11)

- [x] 10.1 Code: `/board` toggles a live panel (`setWidget` `openspec-board-panel`, above the editor) with a header per column and a line per card, cap with a `... N more` line, the summary widget hidden while open, poll only while open, `/board all`, `/board <change>` with `getArgumentCompletions` opening only the documents overlay, and the old keyboard list (selection, `a` key) removed; verify with `claude plugin test .` green and no reference left to the removed list code
- [x] 10.2 Tests: panel lines per column and cap (16 in the TUI, 10 as `string[]` in rpc), toggle off restores the summary, `/board all` on and off and when closed, completions, `/board <change>` with PageDown and Esc, archived change, unknown name, no-UI and rpc safety, shutdown idempotence, live update on events and on the poll; verify all pass and the Claude tests are unchanged (96 pass, was 87)
- [x] 10.3 README pi section describes the panel, `/board all` and `/board <change>`; verify by reading it against the spec
- [x] 10.4 Real session: `/board` opens the panel above the editor, the conversation above it stays visible and the summary line is hidden (observed in tmux with pi 1.10.0)
- [x] 10.5 Real session: text typed while the panel is open appears in the editor (observed: `typed while open`), and a second `/board` closes the panel and the summary returns
- [x] 10.6 Real session: `/board all` shows `Archived (6)` with 6 lines (instead of `Archived (5)`)
- [x] 10.7 Real session: `/board zero-a` opens the documents overlay with tabs, PageDown scrolls, Esc closes it and the panel is not opened
- [x] 10.8 Real session: `/board nonexistent` shows `Unknown change: nonexistent`
- [x] 10.9 Real session in a folder without an OpenSpec root: the panel shows the CLI message and `Ask the agent to run `openspec init``
- [x] 10.10 Real session: after `/reload` there is one summary line and `/board` still works (timers across a reload are not observable from outside)
- [x] 10.11 Real session: pi cuts a `string[]` widget at 10 lines, so a 16-line cap needs a component widget; verify the TUI shows all 6 archived cards under `/board all` (observed)
- [ ] 10.12 Look and readability of the panel and its spacing on the user's own terminal and theme (needs a human eye)

## 11. Claude-like board panel (specs: pi-board; design decision 12)

- [x] 11.1 Code: panel open by default after the first refresh with a root (hidden by `/board`, not reopened by refreshes, reset at `session_start`), all columns always with `(0)`, bordered colored boxes via the injected theme, side by side from 100 columns and stacked below, per-column row budget with `+N more`, Archived names flowing in one box; verify with `claude plugin test .` green
- [x] 11.2 Code: `/board open` with `ctx.ui.select` and the existing documents overlay, `open` in completions, refresh on `tool_execution_end` (write, edit, bash), `subagents:started|completed|failed`, `session_start`, and a poll that survives a throwing call; verify with tests (shortcut not bound: `registerShortcut` is typed but free key combinations depend on the terminal)
- [x] 11.3 Tests: auto-open, no auto-open without root or after hiding, all columns with one change, 100/99 threshold and exact line widths at several widths, equal box widths, SGR colors and bold, truncation, per-column budget wide and stacked, archived flow and `/board all`, running/refusal colors, rpc plain text, picker choose/cancel/empty/rpc, every refresh trigger, a failing poll recovering (105 pass, was 96; Claude tests untouched)
- [x] 11.4 Specs: pi-board updated (open by default, all columns, boxes and colors, cards, side by side, budget, live triggers, picker); verify `openspec validate pi-openspec-board-package --strict` and `claude-code-openspec-board-mod --strict` pass
- [x] 11.5 README pi section describes the panel, colors (need a color terminal), `/board`, `/board open`, `/board all`, `/board <change>`; verify by reading it against the specs
- [x] 11.6 Real session (pi 1.10.0, tmux, 150 columns, scratch project): the panel is there at start without typing, four boxes plus Archived with `Propose (0)` empty, SGR colors per box (blue, green, yellow, magenta), typing in the editor works
- [x] 11.7 Real session: 90 columns shows the stacked layout; a resize from 150 to 90 re-lays out by itself; a project with one change shows three empty `(0)` boxes; 14 cards in one column stay within 17 lines with `+8 more`
- [x] 11.8 Real session: `/board` hides it and the summary returns, `/board` shows it again; `/board open` lists the cards, choosing one opens the documents overlay and Esc closes it
- [x] 11.9 Real session: a task ticked externally shows within 6 s, and after one real agent turn (`Reply with exactly one word: ok`) the panel is still shown and a later tick shows within 6 s; after `/reload` exactly one panel remains and still updates
- [ ] 11.10 Look and readability of the boxes, colors and spacing on the user's own terminal and theme (needs a human eye)

