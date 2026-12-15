# openspec-board

A Claude Code mod: `/board` opens a pane that shows the OpenSpec changes of the current project as a kanban board, and lets you hand the next phase of a change to the main agent or a subagent.

## Install and open

Requires Claude Code v2.1.304 or later (mods API, `$.prompt.submit` interrupt handling), the `openspec` CLI on PATH, and a project with an OpenSpec root.

```bash
claude --plugin-dir /path/to/openspec_kanbanboard      # try it for one session
# or install it as a plugin from a marketplace that lists this folder
```

In the session, run `/board`. The pane shows the columns Propose, Ready to apply, Apply, Review and Done (and Archived after "Show archived"). Esc closes it. The board refreshes every 3 seconds while the pane is open and after each main-session turn; nothing runs while it is closed.

Columns are derived from `openspec list --json` and `openspec status --change <name> --json` on every refresh; the board keeps no card positions. Changes using a schema other than `spec-driven` are listed as unsupported. If `openspec` is missing, the pane shows an error and no cards.

## Initialize OpenSpec from the board

In a folder with no OpenSpec root the pane shows the CLI's message and an "Initialize OpenSpec here" button (not shown when `openspec` is missing). The button opens a confirm view with the session's working directory and the exact command; nothing runs until you press Confirm, and Cancel leaves the view unchanged:

```bash
openspec init --tools claude --scope project --no-animation
```

- `--tools claude` sets up Claude Code skills, `--scope project` keeps them in this project (nothing is installed machine-wide), `--no-animation` makes it run non-interactively.
- It creates `openspec/config.yaml` and skills under `.claude/skills/` and `.agents/skills/` in that folder. These are project writes made by the `openspec` CLI, not by this mod.
- On success the board refreshes and shows "No changes.". On failure it shows the command's output and keeps the button so you can retry.

## Dispatch, review and approval

- Each card has a button for its next phase: Complete proposal (Propose), Apply (Ready to apply), Continue apply (Apply), Request changes (Review), Sync & archive (Done). Archived cards have none.
- Pressing it asks for the executor, "Main agent" or "Subagent", and starts nothing until you press Confirm (Cancel does nothing). Confirming sends the main session a prompt naming the change and the OpenSpec skill for the phase; for "Subagent" the prompt says a subagent must do the work. Prompts are sent only on your confirmation, never on a timer.
- While the work runs the card shows the phase and executor. The card changes column only when OpenSpec state changes, except that a Ready to apply card with a running apply is drawn in Apply (0/N tasks) and returns to Ready to apply if the run ends without progress, is refused or is cleared. Only one dispatch per change can run at a time.
- **no progress yet**: the main session finished (or you interrupted it) after the dispatch and the OpenSpec state is unchanged. A background subagent can still be running, hence "yet". Dispatch again when you like. A refused prompt shows "dispatch refused: <reason>".
- **Review** holds changes whose tasks are all complete. "Approve" asks for confirmation, then records the task counts in the mod's local store (no OpenSpec file is written) and the card moves to Done. If the counts later differ (a task was added) the approval is ignored and the card is derived again. Approvals are per machine and are lost if the store is cleared (the card then shows Review again).
- **Request changes** takes feedback (required) and an executor, and tells the agent to first add the feedback as new unchecked tasks (before changing any code, updating specs or design if needed), then do and tick each one; the board tracks progress only through the tasks file. While it runs the card is drawn in Apply. If no task is added, it returns to Review with "no progress yet".
- **Approval tool**: the agent has a `board_approve { change }` tool (`mcp__openspec-board__board_approve`) for when you ask it to approve a change. Every call goes through Claude Code's permission prompt ("Approve <change> on the board?"); if you allow it, the approval is recorded and the card moves to Done, if you deny it nothing is recorded. It errors if the change is unknown or not in Review. The board's Approve button keeps its own confirm view. Do not allow-list the tool. Caveat: a permissive permission mode or an "always allow" rule may skip the prompt; this is unverified.

Applies started in conversation are shown too: when the apply skill runs for a change (the last line of its prompt is `ARGUMENTS: <change>`), or a subagent is started with a task that names `openspec-apply-change` and exactly one change, that card gets a running Apply marker, as if dispatched from the board. The propose, update-change, sync-specs and archive-change skills are detected the same way and show a running marker labeled Propose, Update or Done; these never move the card (the files decide the column), and the marker clears when the card disappears (archive). Limits: a run with no change named (or an unknown name) is not detected; a subagent that only preloads the skill and names a change is also marked; an existing marker is never replaced.

## Security

Mods are not sandboxed and run with your permissions. This one only runs `openspec` (fixed argument shapes, the change name as a single argument, no shell), writes no files itself and makes no network calls. The one command that writes is `openspec init`, run only after you confirm it in the pane. It submits prompts to your session only after you confirm a dispatch, and Claude sees them as sent by this mod.

## Tests

`claude plugin test` runs the `*.test.ts` files.
