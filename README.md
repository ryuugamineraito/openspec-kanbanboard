# openspec-board

A Claude Code mod: `/board` opens a read-only pane that shows the OpenSpec changes of the current project as a kanban board. It only tells you which step each change is in. You do not move cards: you ask the main agent in conversation and the card follows.

## Install and open

Requires Claude Code v2.1.304 or later, the `openspec` CLI on PATH, and a project with an OpenSpec root.

```bash
claude --plugin-dir /path/to/openspec_kanbanboard      # try it for one session
```

To install it for every project (this repo is its own marketplace):

```bash
claude plugin marketplace add ryuugamineraito/openspec-kanbanboard   # or a local path to this folder
claude plugin install openspec-board@openspec-kanbanboard --scope user
```

Restart Claude Code afterwards. Update later with `claude plugin marketplace update openspec-kanbanboard`.

In the session, run `/board`. The pane shows the columns Propose, Ready to apply, Apply, Review and Done (and Archived after "Show archived"). Esc closes it. The board refreshes every 3 seconds while the pane is open and after each main-session turn; nothing runs while it is closed.

The buttons are "Show archived / Hide archived", "Refresh", the cards themselves (open the document view) and, in that view, Back and the tabs. They change the display, not your changes. There is no phase, approve or initialize button.

Columns are derived from `openspec list --json` and `openspec status --change <name> --json` on every refresh; the board keeps no card positions. Changes using a schema other than `spec-driven` are listed as unsupported. If `openspec` is missing, the pane shows an error and no cards.

With no OpenSpec root the pane shows the CLI's message and the hint "Ask the agent to run `openspec init`." There is no button for it.

## Viewing a change

Click a card to read the change's documents in the same pane: a Back button and the change name, then tabs Tasks (shown first), Proposal, Design and one per spec file (named after its capability folder), rendered as markdown. Only files that exist get a tab. Long documents scroll with the wheel or scroll keys (terminal; other surfaces scroll the whole pane). Back returns to the board; Esc still closes the pane. While a view is open the selected file is re-read on each refresh, so ticked tasks appear live.

It only reads: the paths come from `openspec status --change <name> --json` and any path outside the change's folder is ignored. Archived changes and unsupported schemas show "Documents are not shown ..." instead. A file that cannot be read shows its error in place.

## How cards move: ask the agent

Cards move only because files change. Ask the main agent to propose, apply, sync or archive a change (or to delegate the apply to a subagent) and the card follows. Review holds changes whose tasks are all complete and that are not approved.

- **Running indication**: when the apply skill runs for a change, or a subagent is started with a task that names `openspec-apply-change` and exactly one change, the card shows `running: Apply by main agent` (or `by subagent`). The propose, update-change, sync-specs and archive-change skills are detected the same way and show a running line labeled Propose, Update or Done. Only a running apply on a Ready to apply card changes its column (drawn in Apply, 0/N); other markers never move a card, and a marker clears when the files change or the card disappears (archive).
- **no progress yet**: the main session finished (or you interrupted it) and the OpenSpec state is unchanged. A background subagent can still be running, hence "yet". A Ready to apply card returns from Apply to Ready to apply.
- **Detection limits**: the skill's last line must be `ARGUMENTS: <change>`; a run with no change named (or an unknown name) is not detected. A subagent prompt must name `openspec-apply-change`; if it names several changes, the one written nearest that skill name is marked (a tie marks nothing, and a different change named nearer the skill is misread). The names are loaded on demand, so the pane need not be open. A subagent that only preloads the skill and names a change is also marked. There is one marker per change: a running one is kept, a "no progress yet" one is replaced by the new run.

## Approval

Tell the agent to approve a change in Review. It calls the `board_approve { change }` tool (`mcp__openspec-board__board_approve`). Every call goes through Claude Code's permission prompt ("Approve <change> on the board?"); if you allow it, the task counts are recorded in the mod's local store (no OpenSpec file is written) and the card moves to Done; if you deny it, nothing is recorded. It errors if the change is unknown or not in Review. This is the only way to approve.

If the task counts later differ (a task was added) the approval is ignored and the card is derived again. Approvals are per machine and are lost if the store is cleared (the card then shows Review again).

Do not allow-list the tool. Caveat: a permissive permission mode or an "always allow" rule may skip the prompt; this is unverified.

## Styling

Column headers and card borders are colored per phase (Propose blue, Ready to apply cyan, Apply yellow, Review magenta, Done green, Archived gray) using basic ANSI names, so your terminal theme picks the shades. Cards with tasks show a text bar such as `####...... 3/8` (`#` done, `.` left) and Review cards say "needs review". Color is never the only signal: headers name the phase and count, and cards keep their counts and status as text.

## Security

Mods are not sandboxed and run with your permissions. This one only runs `openspec list` and `openspec status` (fixed argument shapes, the change name as a single argument, no shell), reads only the open change's own documents inside its folder, makes no network calls and submits no prompts. It writes only to its own store (approvals and transient running markers), never to your project.

## Tests

`claude plugin test` runs the `*.test.ts` files.
