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

In the session, run `/board`. The pane shows the columns Propose, Ready to apply, Apply, Review and Archived (the 5 most recent archived changes; "Show all archived" lists them all). Esc closes it. The board refreshes every 3 seconds while the pane is open and after each main-session turn; nothing runs while it is closed.

The buttons are "Show all archived / Show recent archived", "Refresh", the cards themselves (open the document view) and, in that view, Back and the tabs. They change the display, not your changes. There is no phase or initialize button.

Columns are derived from `openspec list --json` and `openspec status --change <name> --json` on every refresh; the board keeps no card positions. Changes using a schema other than `spec-driven` are listed as unsupported. If `openspec` is missing, the pane shows an error and no cards.

With no OpenSpec root the pane shows the CLI's message and the hint "Ask the agent to run `openspec init`." There is no button for it.

## Viewing a change

Click a card to read the change's documents in the same pane: a Back button and the change name, then tabs Tasks (shown first), Proposal, Design and one per spec file (named after its capability folder), rendered as markdown. Only files that exist get a tab. Long documents scroll with the wheel or scroll keys (terminal; other surfaces scroll the whole pane). Back returns to the board; Esc still closes the pane. While a view is open the selected file is re-read on each refresh, so ticked tasks appear live.

It only reads: the paths come from `openspec status --change <name> --json` and any path outside the change's folder is ignored. Archived changes and unsupported schemas show "Documents are not shown ..." instead. A file that cannot be read shows its error in place.

## How cards move: ask the agent

Cards move only because files change. Ask the main agent to propose, apply, sync or archive a change (or to delegate the apply to a subagent) and the card follows. Review means the change has tasks, all of them complete, and it is not archived: it is waiting for you. You either ask the agent for changes (new tasks return the card to Apply) or ask it to archive the change, which moves the card to Archived. The board registers no tool and has no approval step.

- **Running indication**: when the apply skill runs for a change, or a subagent is started with a task that names `openspec-apply-change` and exactly one change, the card shows `running: Apply by main agent` (or `by subagent`). The propose, update-change, sync-specs and archive-change skills are detected the same way and show a running line labeled Propose, Update, Sync or Archive. Only a running apply on a Ready to apply card changes its column (drawn in Apply, 0/N); other markers never move a card, and a marker clears when the files change or the card disappears (archive).
- **no progress yet**: the main session finished (or you interrupted it) and the OpenSpec state is unchanged. A background subagent can still be running, hence "yet". A Ready to apply card returns from Apply to Ready to apply.
- **Detection limits**: the skill's last line must be `ARGUMENTS: <change>`; a run with no change named (or an unknown name) is not detected. A subagent prompt must name `openspec-apply-change`; if it names several changes, the one written nearest that skill name is marked (a tie marks nothing, and a different change named nearer the skill is misread). The names are loaded on demand, so the pane need not be open. A subagent that only preloads the skill and names a change is also marked. There is one marker per change: a running one is kept, a "no progress yet" one is replaced by the new run.

## Styling

Column headers and card borders are colored per phase (Propose blue, Ready to apply cyan, Apply yellow, Review magenta, Archived gray) using basic ANSI names, so your terminal theme picks the shades. Cards with tasks show a text bar such as `####...... 3/8` (`#` done, `.` left) and Review cards say "needs review: ask the agent for changes or to archive". Color is never the only signal: headers name the phase and count, and cards keep their counts and status as text.

## Security

Mods are not sandboxed and run with your permissions. This one only runs `openspec list` (also with `--archived`) and `openspec status` (fixed argument shapes, the change name as a single argument, no shell), reads only the open change's own documents inside its folder, makes no network calls and submits no prompts. It writes only to its own store (transient running markers), never to your project.

## pi

The same read-only board also works in the pi coding agent (1.10 tested). It is a pi package: the root `package.json` has a `pi` key pointing at `pi/extension.ts`.

```bash
pi install git:github.com/ryuugamineraito/openspec-kanbanboard   # install (project-scoped installs need project trust)
pi -e ./pi/extension.ts                                          # or try it for one session from a clone
```

Needs the `openspec` CLI on PATH and a project with an OpenSpec root, and uses the same column rules as above (Propose, Ready to apply, Apply, Review, Archived with the 5 newest; `spec-driven` only).

- **The panel** opens by itself above the editor when the project has an OpenSpec root (no command needed, also after `/reload`). The chat moves up instead of being covered and you keep typing. It always shows the columns Propose, Ready to apply, Apply and Review (empty ones as `Name (0)`) as bordered boxes with a bold, colored title (Propose blue, Ready to apply cyan, Apply yellow, Review magenta, Archived gray, mapped to your pi theme), and an Archived box below with the recent names. At 100 columns or more the four boxes sit side by side, below that they stack with one line per card. A card shows its name, a bar with `x/y`, "needs review" (bold magenta), and running (yellow) or "no progress yet" (red) hints. It is at most 18 lines (30 with `/board all`); cards that do not fit become `+N more` in their column, and Archived shrinks first. Colors need a color terminal; every phase, count and status is also written as text. It refreshes every 3 seconds and after agent turns, `write`/`edit`/`bash` tool calls, `/reload` and subagent events. In pi's rpc mode it is a plain-text list of at most 10 lines.
- **Widget**: one plain-text line under the editor (`Apply 2 · Review 1`), shown only while the panel is hidden, or when there is no root or no CLI (it then says so and the panel stays closed).
- **`/board`**: hides the panel (the one-line widget returns) and shows it again; a hidden panel stays hidden until you run it again or reload.
- **`/board open`**: pi's selector lists every card as `name  (Column x/y)`; choose one to read its documents (same overlay as `/board <change>`). The panel cannot take the keyboard, which is why cards are picked here. No keyboard shortcut is bound.
- **`/board all`**: shows all archived changes instead of the 5 newest (and shows the panel if it is hidden); run it again to go back.
- **`/board <change>`** (the name completes with Tab, archived names too): opens that change's documents in an overlay: Tasks first, then Proposal, Design and one tab per spec, as markdown. Keys: up/down and page up/down scroll, left/right (or tab) switch tabs, Esc closes. The overlay captures the keyboard only while it is open. Archived changes show no documents. In rpc mode there is no overlay (a short notice instead); in print and JSON mode nothing is drawn.
- **Read-only**: no tool, no write, no key that changes a change. Ask the agent to propose, apply or archive and the card follows.
- **Running hints**: a typed `/skill:openspec-apply-change <change>` (or the propose, update-change, sync-specs, archive-change skills) marks that change as running. With the optional companion below, an `Agent` call whose prompt names `openspec-apply-change` and a change is marked "running: Apply by subagent". The `subagents:completed` and `subagents:failed` events end it by matching the call's `description`; when nothing changed the card shows "no progress yet".

Security: pi extensions are not sandboxed and run with your permissions. This one only runs `openspec list` (also `--archived`) and `openspec status --change <name>` with `--json` through an argv array (no shell, the change name is one argument), reads only paths inside the change's own folder, makes no network calls, registers no tool and writes nothing.

### Optional companion: subagents

```bash
pi install npm:@tintinweb/pi-subagents   # pi >= 1.1.0
```

The board works fine without it. Detection of subagent applies depends on that package's `Agent` tool and `subagents:*` event names, which may change between versions (checked against 0.27). `nicobailon/pi-subagents` uses a different tool and events and is not supported in this version.

## Tests

`claude plugin test .` runs the `*.test.ts` files, including the pi ones (`pi/board.test.ts` runs the pi code against a stub of pi's API, `pi/stub.ts`). `pi/board.ts` holds the logic and must stay free of `node:` and dynamic imports for that; `pi/extension.ts` is the thin entry that injects pi's own modules.
