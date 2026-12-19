# Spec Delta

## Purpose

Shows on the board what the agent is doing to a change, from what happens in the session.

## ADDED Requirements

### Requirement: Apply started in the session is shown on the card
The board SHALL treat an apply that starts in the session (the apply skill run for a named change, or a subagent started with a task that applies a named change) as a running apply for that change, naming the main agent or the subagent, and SHALL keep at most one marker per change.

#### Scenario: Main agent applies by conversation
- **WHEN** the user asks the main agent to apply change `x` and the apply skill runs with `x` as its argument
- **THEN** the card for `x` shows a running apply by "main agent" and, if it was Ready to apply, is shown in Apply

#### Scenario: Subagent applies by conversation
- **WHEN** a subagent is started whose task names change `x` and the apply skill
- **THEN** the card for `x` shows a running apply by "subagent"

#### Scenario: Prompt names several changes
- **WHEN** a subagent's task names the apply skill and several changes, such as one to apply and one worked on in parallel
- **THEN** only the change named nearest to the apply skill's name is marked, and none is marked if two are equally near

#### Scenario: Board not loaded yet
- **WHEN** an apply is detected while the pane has never been opened, or for a change created since the last refresh
- **THEN** the change names are loaded on demand and the card is still marked

#### Scenario: No change named
- **WHEN** the apply skill runs with no change name, or a name that matches no change
- **THEN** no card is marked

#### Scenario: One marker per change
- **WHEN** a second apply event names a change whose marker is running
- **THEN** the running marker is kept and no second marker is created

#### Scenario: Earlier finished marker replaced
- **WHEN** an apply event names a change whose marker shows "no progress yet"
- **THEN** that marker is replaced by a new running one

### Requirement: Other phases started in the session show as running
The board SHALL, for a change named in the final `ARGUMENTS:` line of the propose, update-change, sync-specs or archive-change skill, show a running indication on that card naming the skill's phase, without changing the card's column.

#### Scenario: Propose by conversation
- **WHEN** the user asks the main agent to propose and the propose skill runs with change `x` as its argument
- **THEN** the card for `x` shows a running indication for Propose and stays in the column its files give

#### Scenario: Archive by conversation
- **WHEN** the archive skill runs for a change in Review
- **THEN** the card stays in Review with a running indication until it leaves the active list (it appears in Archived) or the state changes

#### Scenario: Not named
- **WHEN** one of these skills runs with no change named or an unknown name
- **THEN** no card is marked

### Requirement: Running work is visible and the column follows the files
While work is running on a card, the card SHALL show the phase and who does it, and SHALL stay in its derived column until OpenSpec state changes, except that a running apply on a Ready to apply card is shown in Apply. If a main-session turn ends with the derived state unchanged, the card SHALL show that there is no progress yet.

#### Scenario: Running
- **WHEN** work has been detected on a card and the state has not changed
- **THEN** the card shows the phase, the executor and a running indication

#### Scenario: Column moves only with the files
- **WHEN** the files show new progress
- **THEN** the card moves to the column derived from the new state and the running indication clears

#### Scenario: No progress yet
- **WHEN** the main session finishes or is interrupted and the derived state is the same as when the work was detected
- **THEN** the card stays in its column and shows "no progress yet", and a Ready to apply card is shown in Ready to apply again

#### Scenario: Subagent turn does not count
- **WHEN** only a subagent turn completes
- **THEN** the card still shows the running indication
