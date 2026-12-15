# Spec Delta

## Purpose

Lets the user move a change to its next OpenSpec phase from the board by choosing which agent does the work, and shows that work on the card while it runs.

## ADDED Requirements

### Requirement: Next phase can be requested from a card
The board SHALL offer, on each supported card, an action for the phase that follows its column, and SHALL NOT change any file itself.

#### Scenario: Action per column
- **WHEN** a card is in Propose, Ready to apply, Apply, Review or Done
- **THEN** the card offers the matching action: complete the proposal artifacts, apply, continue apply, approve or request changes, or sync specs and archive

#### Scenario: Archived card
- **WHEN** a card is in the Archived column
- **THEN** it offers no phase action

### Requirement: User chooses the executor before dispatch
The board SHALL ask the user to choose between the main agent and a subagent before any phase work starts, and SHALL start nothing until the user confirms.

#### Scenario: Choice shown
- **WHEN** the user requests a phase on a card
- **THEN** the board shows the choices "Main agent" and "Subagent" and the change and phase to be run

#### Scenario: Cancelled
- **WHEN** the user dismisses the choice
- **THEN** nothing is dispatched and the card is unchanged

### Requirement: Dispatch runs the matching OpenSpec workflow
On confirmation the board SHALL send the main session an instruction naming the change and the OpenSpec workflow for the phase, and for the subagent choice SHALL state that a subagent must do the work.

#### Scenario: Main agent
- **WHEN** the user confirms "Main agent" for the apply phase of change `x`
- **THEN** the main session receives an instruction to apply change `x` itself

#### Scenario: Subagent
- **WHEN** the user confirms "Subagent" for the apply phase of change `x`
- **THEN** the main session receives an instruction to delegate applying change `x` to a subagent

### Requirement: Review can send a change back with feedback
For a card in Review, the board SHALL let the user write feedback and choose an executor, and on confirmation SHALL send the main session an instruction to turn that feedback into new unchecked tasks (and update specs or design if the feedback changes requirements) and then apply them.

#### Scenario: Request changes
- **WHEN** the user enters feedback "login button is misaligned", chooses "Subagent" and confirms on the Review card of change `x`
- **THEN** the main session receives an instruction containing the feedback, naming change `x`, asking for new tasks to be added to its tasks file and applied, and stating that a subagent must do the work

#### Scenario: Empty feedback
- **WHEN** the user confirms a request for changes with no feedback text
- **THEN** nothing is dispatched and the board asks for feedback

#### Scenario: Sent back
- **WHEN** the work adds unchecked tasks to the change
- **THEN** the card is derived into the Apply column

#### Scenario: Tasks recorded first
- **WHEN** a request for changes is dispatched
- **THEN** the instruction tells the agent to add the feedback as new unchecked tasks to the tasks file before changing any code, to tick each task as it is finished, and that the board tracks progress only through the tasks file

#### Scenario: Running request is shown in Apply
- **WHEN** a request for changes is running for a card that was in Review
- **THEN** the card is shown in Apply with the running indication, and returns to Review showing "no progress yet" if the run ends with no new tasks

### Requirement: Other phases started outside the board show as running
The board SHALL, for a change named in the final `ARGUMENTS:` line of the propose, update-change, sync-specs or archive-change skill, show a running indication on that card naming the skill's phase, without changing the card's column.

#### Scenario: Propose by conversation
- **WHEN** the user asks the main agent to propose and the propose skill runs with change `x` as its argument
- **THEN** the card for `x` shows a running indication for Propose and stays in the column its files give

#### Scenario: Archive by conversation
- **WHEN** the archive skill runs for a change in Done
- **THEN** the card shows a running indication until it leaves the board or the run ends

#### Scenario: Not named
- **WHEN** one of these skills runs with no change named or an unknown name
- **THEN** no card is marked

### Requirement: The agent can approve a change only after the user allows it
The board SHALL give the main agent a tool to approve a change in Review, SHALL make Claude Code ask the user for permission on every call, naming the change, and SHALL record the approval only if the user allows it.

#### Scenario: User allows
- **WHEN** the user tells the agent to approve change `x`, the agent calls the approval tool for `x`, a card in Review, and the user allows the permission prompt
- **THEN** the approval is recorded with the change's current task counts and the card moves to Done, with no confirmation in the board

#### Scenario: User denies
- **WHEN** the user denies the permission prompt
- **THEN** nothing is recorded and the card stays in Review

#### Scenario: Asked every time
- **WHEN** the agent calls the approval tool
- **THEN** the permission prompt is shown for that call, and a call the user has not allowed records nothing

#### Scenario: Not in Review
- **WHEN** the user allows a call for a change that is not in Review, or that does not exist
- **THEN** the tool returns an error and nothing is recorded

### Requirement: Dispatched work is visible on the card
While dispatched work runs, the card SHALL show the phase and the executor, and SHALL stay in its derived column until OpenSpec state changes, except that a running apply dispatch on a Ready to apply card shows it in Apply.

#### Scenario: Running
- **WHEN** a dispatch has been confirmed and the work has not finished
- **THEN** the card shows the requested phase, the chosen executor and a running indication

#### Scenario: Column moves only with the files
- **WHEN** dispatched work finishes and the files show new progress
- **THEN** the card moves to the column derived from the new state and the running indication clears

### Requirement: Apply started outside the board is shown on the card
The board SHALL treat an apply that starts in the session without a board dispatch (the apply skill run for a named change, or a subagent started with a task that applies a named change) as a running apply dispatch for that change, and SHALL NOT start a second marker for a change that already has one.

#### Scenario: Main agent applies by conversation
- **WHEN** the user asks the main agent to apply change `x` and the apply skill runs with `x` as its argument
- **THEN** the card for `x` shows a running apply by "main agent" and, if it was Ready to apply, is shown in Apply

#### Scenario: Subagent applies by conversation
- **WHEN** a subagent is started whose task names change `x` and the apply skill
- **THEN** the card for `x` shows a running apply by "subagent"

#### Scenario: No change named
- **WHEN** the apply skill runs with no change name, or a name that matches no change
- **THEN** no card is marked

#### Scenario: Board dispatch already marked
- **WHEN** an apply started from the board begins
- **THEN** the existing marker is kept and no second marker is created

### Requirement: Dispatch without progress leaves the card unchanged
If a dispatch ends or is refused without changing OpenSpec state, the card SHALL remain in its column and SHALL show that the last dispatch made no progress yet.

#### Scenario: Work stops without progress
- **WHEN** the main session finishes or is interrupted after the dispatch and the derived state is the same as before
- **THEN** the card stays in its column, shows "no progress yet", and the user can dispatch again

#### Scenario: Dispatch refused
- **WHEN** the prompt to the main session is refused or dropped
- **THEN** the card is unchanged, shows that the dispatch was refused with the reason, and the user can dispatch again

### Requirement: One active dispatch per change
The board SHALL NOT start a second dispatch for a change while one is running.

#### Scenario: Second request
- **WHEN** the user requests a phase on a card that already has running dispatched work
- **THEN** the board refuses the request and shows that work is already running
