# Spec Delta

## Purpose

Shows the OpenSpec changes of the current project as a read-only kanban board inside Claude Code, with each card's column derived from OpenSpec state rather than stored separately.

## ADDED Requirements

### Requirement: Board shows one card per change
The board SHALL show one card for each active OpenSpec change in the project, labeled with the change name.

#### Scenario: Changes are listed
- **WHEN** the board is opened in a project with two active changes
- **THEN** it shows exactly two cards, one per change name

#### Scenario: No changes
- **WHEN** the board is opened in a project with no active changes
- **THEN** it shows the empty columns and a message that there are no changes

### Requirement: Column is derived from OpenSpec state
The board SHALL place each card in a column computed from OpenSpec CLI output and, for Review and Done, the user's recorded approval, and SHALL NOT keep its own record of a card's column.

#### Scenario: Artifacts incomplete
- **WHEN** a change has at least one of proposal, specs, design or tasks not done
- **THEN** its card is in the Propose column and shows how many of the 4 artifacts are done

#### Scenario: Ready to apply
- **WHEN** all four artifacts are done and no tasks are complete
- **THEN** its card is in the Ready to apply column

#### Scenario: Applying
- **WHEN** a change has some but not all tasks complete
- **THEN** its card is in the Apply column and shows completed and total tasks

#### Scenario: Apply running before the first task
- **WHEN** a change has all artifacts done and no tasks complete, and an apply for it is running
- **THEN** its card is in the Apply column showing 0 completed of its total tasks and the running indication

#### Scenario: Running apply ends without progress
- **WHEN** that apply ends with no task completed
- **THEN** the card returns to the Ready to apply column

#### Scenario: Review
- **WHEN** a change has at least one task, all tasks are complete, and the change is not approved
- **THEN** its card is in the Review column

#### Scenario: Done
- **WHEN** a change has at least one task, all tasks are complete, and the change is approved
- **THEN** its card is in the Done column

### Requirement: Approval is recorded only through the agent's approval tool after the user's permission
The board SHALL record an approval only when the agent's approval tool is called for a card in Review and the user allows it, SHALL store it with the change's task counts at that moment, and SHALL treat it as not approved when the counts later differ.

#### Scenario: Approve
- **WHEN** the agent calls the approval tool for a card in Review and the user allows the permission prompt
- **THEN** the card moves to Done and no OpenSpec file is changed

#### Scenario: No board control approves
- **WHEN** the board is shown with a card in Review
- **THEN** the pane offers no way to approve it

#### Scenario: Stale approval
- **WHEN** an approved change gains a task, so its task counts differ from those recorded
- **THEN** the card is derived into Apply or Review again, and the old approval is ignored

#### Scenario: Approval lost
- **WHEN** no approval is recorded for a change whose tasks are all complete
- **THEN** its card is in Review

### Requirement: Cards can be read at a glance
The board SHALL show a text progress bar for tasks on each card that has tasks, SHALL mark cards waiting for the user's review, and SHALL color each phase distinctly while also naming it in text, so no meaning depends on color alone.

#### Scenario: Progress bar
- **WHEN** a card has 3 of 8 tasks complete
- **THEN** it shows a bar with 3 of 8 cells filled next to the text "3/8"

#### Scenario: Waiting for review
- **WHEN** a card is in Review
- **THEN** it shows the text "needs review" so the user can tell which cards are waiting for them

#### Scenario: Not color alone
- **WHEN** the terminal shows no colors
- **THEN** each column header still names its phase and each card still shows its counts and status in text

### Requirement: Archived changes are hidden by default
The board SHALL show an Archived column for archived changes only when the user turns it on.

#### Scenario: Default view
- **WHEN** the board is opened
- **THEN** no archived changes are shown

#### Scenario: Archived toggled on
- **WHEN** the user turns on the Archived column
- **THEN** archived changes appear as cards in it

### Requirement: Board stays current
The board SHALL refresh its cards when the OpenSpec state changes, without the user reopening it.

#### Scenario: Task completed
- **WHEN** a task in a change's tasks file is marked complete while the board is open
- **THEN** the card's task count and column update within a few seconds

### Requirement: Only the spec-driven schema is supported
The board SHALL support changes that use the `spec-driven` schema and SHALL mark a change using any other schema as unsupported instead of placing it in a column.

#### Scenario: Unsupported schema
- **WHEN** a change uses a schema other than `spec-driven`
- **THEN** its card is shown as unsupported with the schema name and is not placed in a phase column

### Requirement: Board degrades clearly when OpenSpec is unavailable
The board SHALL report a clear error and show no cards when the `openspec` command cannot be run or the project has no OpenSpec root.

#### Scenario: CLI missing
- **WHEN** the `openspec` command is not found
- **THEN** the board shows a message that OpenSpec is not available instead of an empty board

### Requirement: Board shows a hint when there is no OpenSpec project
When the `openspec` command reports no OpenSpec root, the board SHALL show the CLI's message and a hint to ask the agent to run `openspec init`, and SHALL NOT offer or run initialization itself.

#### Scenario: No root
- **WHEN** the board is opened in a folder with no OpenSpec root
- **THEN** it shows the CLI's message, the hint "Ask the agent to run `openspec init`.", and no cards, and no initialize action

#### Scenario: No hint without the CLI
- **WHEN** the `openspec` command is not found
- **THEN** the board shows that OpenSpec is not available and no hint to run `openspec init`

### Requirement: The board is read-only
The board SHALL NOT offer any control that changes a change's state: no phase action, no approve action, no initialize action, no way to start work or send prompts. Its only controls change the display or open documents for reading (show or hide Archived, refresh now, open a card's documents, switch document tab, go back).

#### Scenario: No action controls
- **WHEN** the board shows cards in any column, or the no-root view
- **THEN** the pane exposes no phase, approve or initialize action, only the Archived toggle, refresh and the buttons that open a card, switch tabs and go back

### Requirement: Change documents can be viewed
The board SHALL let the user open a card to read the change's documents as markdown in the same pane, without changing anything. The view SHALL have a Back button and the change name, and one tab per existing file: Tasks, Proposal, Design, then one per spec file labeled with its capability folder name. Tasks SHALL be selected first. The board SHALL read only the files the OpenSpec CLI reports for the change, and only when they lie inside the change's folder. Esc keeps closing the pane.

#### Scenario: Opening a card
- **WHEN** the user clicks a card of a change that has a proposal, design, tasks and a spec
- **THEN** the pane shows the change name, a Back button and the tabs Tasks, Proposal, Design and the spec's capability name, with the Tasks document shown as markdown

#### Scenario: Switching tabs
- **WHEN** the user selects the Proposal tab
- **THEN** the proposal document is shown and the Proposal tab is marked selected

#### Scenario: Back to the board
- **WHEN** the user presses Back
- **THEN** the board is shown again with its columns and cards

#### Scenario: Only the change's own files are read
- **WHEN** the CLI reports a document path outside the change's folder (for example through `..` or a sibling folder whose name starts with the same text)
- **THEN** that path is not read and gets no tab

#### Scenario: Missing files get no tab
- **WHEN** a change has only a proposal
- **THEN** the view shows only the Proposal tab

#### Scenario: Archived or unsupported cards
- **WHEN** the user opens an archived card or a card with an unsupported schema
- **THEN** the view shows a message that documents are not shown for it, with no tabs, and no file is read

#### Scenario: Tasks update while open
- **WHEN** the Tasks tab is open and the agent ticks a task
- **THEN** the shown tasks document updates at the next refresh, and the open tab and view are kept

#### Scenario: A file that cannot be read
- **WHEN** a document is missing, unreadable or too large to read
- **THEN** the view shows the error text in place of the document, and the board keeps working
