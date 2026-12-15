# Spec Delta

## Purpose

Shows the OpenSpec changes of the current project as a kanban board inside Claude Code, with each card's column derived from OpenSpec state rather than stored separately.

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
- **WHEN** a change has all artifacts done and no tasks complete, and an apply dispatch for it is running
- **THEN** its card is in the Apply column showing 0 completed of its total tasks and the running indication

#### Scenario: Running apply ends without progress
- **WHEN** that apply dispatch ends with no task completed or is refused
- **THEN** the card returns to the Ready to apply column

#### Scenario: Request changes running
- **WHEN** a request for changes is running for a change whose files put it in Review
- **THEN** its card is in the Apply column with the running indication, and returns to Review if the run ends with no new tasks

#### Scenario: Review
- **WHEN** a change has at least one task, all tasks are complete, and the change is not approved
- **THEN** its card is in the Review column

#### Scenario: Done
- **WHEN** a change has at least one task, all tasks are complete, and the change is approved
- **THEN** its card is in the Done column

### Requirement: Approval is recorded by the user and can go stale
The board SHALL record an approval only when the user approves a card in Review, SHALL store it with the change's task counts at that moment, and SHALL treat it as not approved when the counts later differ.

#### Scenario: Approve
- **WHEN** the user confirms approval of a card in Review
- **THEN** the card moves to Done and no OpenSpec file is changed

#### Scenario: Stale approval
- **WHEN** an approved change gains a task, so its task counts differ from those recorded
- **THEN** the card is derived into Apply or Review again, and the old approval is ignored

#### Scenario: Approval lost
- **WHEN** no approval is recorded for a change whose tasks are all complete
- **THEN** its card is in Review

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

### Requirement: Board offers to initialize OpenSpec when there is no project
When the `openspec` command reports no OpenSpec root, the board SHALL show that message with an "Initialize OpenSpec here" action, and SHALL run initialization only after the user confirms.

#### Scenario: No root
- **WHEN** the board is opened in a folder with no OpenSpec root
- **THEN** it shows the CLI's message and an "Initialize OpenSpec here" action, and no cards

#### Scenario: Confirm shows what will happen
- **WHEN** the user chooses "Initialize OpenSpec here"
- **THEN** the board shows the folder and the exact command `openspec init --tools claude --scope project --no-animation`, with Confirm and Cancel, and runs nothing yet

#### Scenario: Cancelled
- **WHEN** the user cancels the confirmation
- **THEN** nothing is run and the no-root view is unchanged

#### Scenario: Initialized
- **WHEN** the user confirms and the command succeeds
- **THEN** the board refreshes and shows the empty board with a message that there are no changes

#### Scenario: Initialization fails
- **WHEN** the user confirms and the command fails
- **THEN** the board shows the command's error output, stays on the no-root view, and the user can try again

#### Scenario: No offer without the CLI
- **WHEN** the `openspec` command is not found
- **THEN** no initialize action is offered
