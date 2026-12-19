# Spec Delta

## Purpose

Shows the read-only OpenSpec board inside the pi coding agent. Column derivation, the 5-newest Archived default, the unsupported-schema rule and the read-only stance are those of capability `openspec-board` (change `claude-code-openspec-board-mod`) and apply unchanged; only what is new for pi is specified here.

## ADDED Requirements

### Requirement: The pi board follows the shared board rules
The pi board SHALL use the same columns (Propose, Ready to apply, Apply, Review, Archived), the same derivation from `openspec list --json` and `openspec status --change <name> --json`, and the same Archived default (5 newest, toggle for all) as `openspec-board`, and SHALL keep no stored card positions.

#### Scenario: Same change, same column
- **WHEN** a change has all tasks complete and is not archived
- **THEN** pi shows it in Review, exactly as the Claude board does

#### Scenario: Archived default
- **WHEN** more than 5 changes are archived
- **THEN** the panel shows the 5 newest and `/board all` shows all of them

### Requirement: A persistent widget shows counts per column
The extension SHALL show a one-line plain-text widget under the editor with the count of cards per non-empty working column (Propose, Ready to apply, Apply, Review; Archived is history and not counted), for example `Apply 2 · Review 1`, and SHALL update it after each agent turn and on a slow interval only while the session is active. The widget SHALL NOT depend on color to be understood.

#### Scenario: Counts shown
- **WHEN** two changes are in Apply and one is in Review
- **THEN** the widget reads `Apply 2 · Review 1`

#### Scenario: Nothing to show
- **WHEN** there are no changes
- **THEN** the widget shows a short empty-board text, not an empty line

#### Scenario: Turn ends
- **WHEN** an agent turn ends after a task was ticked
- **THEN** the widget is refreshed and shows the new counts

#### Scenario: Session shuts down
- **WHEN** the session shuts down
- **THEN** every timer the extension started is stopped

### Requirement: The board command toggles a read-only panel above the editor
The `/board` command without an argument SHALL toggle a live panel above the editor (a widget placed above the editor, not an overlay). Per non-empty column (Propose, Ready to apply, Apply, Review, Archived, and Unsupported when present) it SHALL show a header with the card count and one line per card, in plain text without color, cut to the terminal width.

#### Scenario: Open and close
- **WHEN** the user runs `/board` and then `/board` again
- **THEN** the panel appears above the editor and then disappears, and polling stops

#### Scenario: Content
- **WHEN** a card has 3 of 8 tasks complete and one more card is in Review
- **THEN** its column header shows the count and its line shows the name, a progress bar and `3/8`, and the Review card shows a "needs review: ask the agent for changes or to archive" line

#### Scenario: Running and unsupported cards
- **WHEN** a card has a running marker or uses an unsupported schema
- **THEN** its line shows the running hint, or the schema name marked unsupported

### Requirement: The panel is capped and live
The panel SHALL be capped (16 lines in the terminal UI, 10 where pi cuts widgets): when cards do not fit, the last cards SHALL be dropped (Archived first) and never a header or its count, and a final line SHALL read `... N more (use /board <change> to read one)`. It SHALL refresh on the same triggers as the widget and poll the CLI every few seconds only while it is open.

#### Scenario: Cap
- **WHEN** there are more cards than fit the cap
- **THEN** archived cards are dropped first, every column header keeps its count, and the last line says how many are not shown and to use `/board <change>`

#### Scenario: Live update
- **WHEN** a turn ends or a running marker changes while the panel is open
- **THEN** the panel shows the new state

### Requirement: The panel does not cover the chat or take the keyboard
The list SHALL NOT be an overlay: while the panel is open the chat above it SHALL stay readable and the user SHALL be able to keep typing in the editor (the panel takes no focus).

#### Scenario: Chat and typing
- **WHEN** the panel is open
- **THEN** no overlay is open, the chat stays visible above it and typed text reaches the editor

### Requirement: The summary widget is hidden while the panel is open
While the panel is open, the one-line summary widget under the editor SHALL be hidden (the panel headers carry the same counts), and it SHALL be restored when the panel closes, the session shuts down or reloads.

#### Scenario: Panel open
- **WHEN** the panel opens
- **THEN** the summary line is removed

#### Scenario: Panel closed
- **WHEN** the panel closes
- **THEN** the summary line is shown again with the current counts

### Requirement: `/board all` shows all archived changes
`/board all` SHALL toggle between the 5 newest archived changes and all of them in the panel, and SHALL open the panel when it is closed.

#### Scenario: Show all
- **WHEN** 7 changes are archived and the user runs `/board all`
- **THEN** the panel shows `Archived (7)`, and running it again shows `Archived (5)`

#### Scenario: Panel closed
- **WHEN** the panel is closed and the user runs `/board all`
- **THEN** the panel opens already showing all archived changes

### Requirement: Change documents are opened by name in an overlay
`/board <change>` with the name of a known change (active or archived) SHALL open only its documents in a short-lived overlay anchored bottom-center above the editor, with tabs Tasks (first), Proposal, Design and one per spec file (labeled by capability folder), rendered as markdown, only for files that exist. Arrow and page keys scroll, left and right switch tabs, Esc closes it, and it polls only while open. It SHALL open only when pi runs its terminal UI.

#### Scenario: Tabs in order
- **WHEN** a change has tasks, proposal, design and two spec files and the user runs `/board <change>`
- **THEN** an overlay opens with tabs Tasks, Proposal, Design and one per spec, Tasks selected, and Esc closes it

### Requirement: The board command completes names and rejects unknown ones
The `/board` argument SHALL offer `all` and the names of the known active and archived changes as completions, and an unknown name SHALL show the notice `Unknown change: <name>` and open nothing.

#### Scenario: Completions
- **WHEN** the user completes the argument of `/board`
- **THEN** `all` and the names of the active and archived changes are offered

#### Scenario: Unknown name
- **WHEN** the user runs `/board nonexistent`
- **THEN** the notice `Unknown change: nonexistent` is shown and no overlay opens

### Requirement: Only the change's own files are read
Document paths SHALL come from `openspec status --change <name> --json`, only paths inside the change's own folder SHALL be read, archived and unsupported changes SHALL show a not-shown message instead of reading, and a file that cannot be read SHALL show its error in place.

#### Scenario: Path outside the change
- **WHEN** the CLI reports a path outside the change's folder, such as through `../` or a sibling folder with the same name prefix
- **THEN** it gets no tab and is never read

#### Scenario: Unreadable file
- **WHEN** reading the selected file fails
- **THEN** the body shows the error text

#### Scenario: Archived change
- **WHEN** `/board <archived change>` is run
- **THEN** the view says documents are not shown and nothing is read

### Requirement: The pi board is read-only
The extension SHALL register no tool and no control that starts a phase, initializes OpenSpec or moves a card, SHALL write no files, and SHALL run only read-only `openspec` commands (`list`, `list --archived`, `status`) as an argv array, never a shell string. Its only registered command SHALL be `/board`, and the panel and overlay SHALL offer no key or action that changes a change.

#### Scenario: No tool registered
- **WHEN** the extension loads
- **THEN** it registers one command, `/board`, and no tool

#### Scenario: Change name with shell characters
- **WHEN** a change name contains spaces or shell metacharacters
- **THEN** it is passed as a single argv element

### Requirement: No OpenSpec root shows a hint
When the CLI reports no OpenSpec root, the widget and panel SHALL show the CLI's message and the hint "Ask the agent to run `openspec init`." and no control to run it.

#### Scenario: No root
- **WHEN** the project has no OpenSpec root
- **THEN** the panel shows the message and the hint, and the widget shows a short no-OpenSpec text

#### Scenario: CLI missing
- **WHEN** the `openspec` binary is missing
- **THEN** an error is shown and no cards

### Requirement: Only the spec-driven schema is supported
A change whose `schemaName` is not `spec-driven` SHALL be shown as unsupported with the schema name and SHALL NOT be assigned a column.

#### Scenario: Other schema
- **WHEN** a change uses another schema
- **THEN** it is listed as unsupported with that schema's name

### Requirement: The extension is safe without a UI
When pi runs without a UI (print or JSON mode), the extension SHALL NOT throw: UI calls are skipped, and no timer is started for the widget. The documents overlay SHALL be opened only when pi runs its terminal UI (`ctx.mode` is `tui`); in rpc mode, where `hasUI` is true but custom components are not shown, the panel is a plain text widget and `/board <change>` shows a short notice, and neither SHALL throw.

#### Scenario: Print mode
- **WHEN** the session starts with no UI
- **THEN** no widget is drawn, no polling starts and nothing throws

#### Scenario: Board command without UI
- **WHEN** `/board` runs with no UI
- **THEN** it returns without opening a panel or an overlay and without an error
