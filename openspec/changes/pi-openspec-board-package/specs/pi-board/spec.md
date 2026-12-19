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
- **THEN** the overlay shows the 5 newest and a toggle shows all of them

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

### Requirement: The board command opens a read-only overlay
The `/board` command SHALL open an overlay showing a card per change grouped by column, with the change name, tasks `x/y` and a progress bar for cards that have tasks, a "needs review: ask the agent for changes or to archive" line on Review cards, and unsupported cards marked with their schema name. The overlay SHALL close on Esc and SHALL poll the CLI only while it is open.

#### Scenario: Open and close
- **WHEN** the user runs `/board` and then presses Esc
- **THEN** the overlay opens with the cards and then closes, and polling stops

#### Scenario: Progress shown
- **WHEN** a card has 3 of 8 tasks complete
- **THEN** it shows a bar and the text `3/8`

### Requirement: Change documents can be viewed in the overlay
Selecting a card SHALL show its documents as tabs Tasks (first), Proposal, Design and one per spec file (labeled by capability folder), rendered as markdown, only for files that exist.

#### Scenario: Tabs in order
- **WHEN** a change has tasks, proposal, design and two spec files
- **THEN** tabs appear as Tasks, Proposal, Design and one per spec, Tasks selected

### Requirement: Only the change's own files are read
Document paths SHALL come from `openspec status --change <name> --json`, only paths inside the change's own folder SHALL be read, archived and unsupported cards SHALL show a not-shown message instead of reading, and a file that cannot be read SHALL show its error in place.

#### Scenario: Path outside the change
- **WHEN** the CLI reports a path outside the change's folder, such as through `../` or a sibling folder with the same name prefix
- **THEN** it gets no tab and is never read

#### Scenario: Unreadable file
- **WHEN** reading the selected file fails
- **THEN** the body shows the error text

#### Scenario: Archived card
- **WHEN** an archived card is selected
- **THEN** the view says documents are not shown and nothing is read

### Requirement: The pi board is read-only
The extension SHALL register no tool and no control that starts a phase, initializes OpenSpec or moves a card, SHALL write no files, and SHALL run only read-only `openspec` commands (`list`, `list --archived`, `status`) as an argv array, never a shell string. Its only registered command SHALL be `/board`.

#### Scenario: No tool registered
- **WHEN** the extension loads
- **THEN** it registers one command, `/board`, and no tool

#### Scenario: Change name with shell characters
- **WHEN** a change name contains spaces or shell metacharacters
- **THEN** it is passed as a single argv element

### Requirement: No OpenSpec root shows a hint
When the CLI reports no OpenSpec root, the widget and overlay SHALL show the CLI's message and the hint "Ask the agent to run `openspec init`." and no control to run it.

#### Scenario: No root
- **WHEN** the project has no OpenSpec root
- **THEN** the overlay shows the message and the hint, and the widget shows a short no-OpenSpec text

#### Scenario: CLI missing
- **WHEN** the `openspec` binary is missing
- **THEN** an error is shown and no cards

### Requirement: Only the spec-driven schema is supported
A change whose `schemaName` is not `spec-driven` SHALL be shown as unsupported with the schema name and SHALL NOT be assigned a column.

#### Scenario: Other schema
- **WHEN** a change uses another schema
- **THEN** it is listed as unsupported with that schema's name

### Requirement: The extension is safe without a UI
When pi runs without a UI (print or JSON mode), the extension SHALL NOT throw: UI calls are skipped, and no timer is started for the widget. The `/board` overlay SHALL be opened only when pi runs its terminal UI (`ctx.mode` is `tui`); in rpc mode, where `hasUI` is true but custom components are not shown, the command SHALL NOT throw.

#### Scenario: Print mode
- **WHEN** the session starts with no UI
- **THEN** no widget is drawn, no polling starts and nothing throws

#### Scenario: Board command without UI
- **WHEN** `/board` runs with no UI
- **THEN** it returns without opening an overlay and without an error
