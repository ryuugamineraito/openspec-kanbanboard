# Spec Delta

## Purpose

Shows in pi what the agent is doing to a change. The marker model (one marker per change, clearing, "no progress yet", the Ready to apply to Apply override for a running apply only) is that of capability `activity-tracking` (change `claude-code-openspec-board-mod`); this spec defines only how pi detects it.

## ADDED Requirements

### Requirement: An openspec skill typed in pi is shown as running
Because pi has no skill event, the extension SHALL detect a running phase from the `input` event when its text starts with `/skill:` followed by an openspec skill name (`openspec-apply-change`, `openspec-propose`, `openspec-update-change`, `openspec-sync-specs` or `openspec-archive-change`) and the final token is a known change name. It SHALL mark only that change, labeled with the phase and executor "main agent", and SHALL ignore a final token that is not a known change.

#### Scenario: Apply typed for a Ready to apply change
- **WHEN** the user submits `/skill:openspec-apply-change x` and `x` is a known change that is Ready to apply
- **THEN** the card for `x` shows a running apply by "main agent" and is shown in Apply

#### Scenario: Other phase
- **WHEN** the user submits `/skill:openspec-archive-change x` for a known change
- **THEN** the card shows a running Archive line and its column is unchanged

#### Scenario: Unknown name or no name
- **WHEN** the final token is not a known change, or there is no argument
- **THEN** no card is marked

#### Scenario: Not a skill command
- **WHEN** the input text merely mentions `openspec-apply-change` in the middle of a sentence
- **THEN** no card is marked

### Requirement: A subagent apply is detected when tintinweb/pi-subagents is installed
When the optional package `@tintinweb/pi-subagents` is installed, the extension SHALL treat a `tool_call` event for tool `Agent` whose `prompt` contains `openspec-apply-change` as a subagent apply and SHALL mark the known change whose name occurs nearest (whole word, in characters) to that skill name in the prompt, with executor "subagent". If two changes are equally near, none SHALL be marked.

#### Scenario: Subagent applies
- **WHEN** an `Agent` tool call has a prompt naming `openspec-apply-change` and change `x`
- **THEN** the card for `x` shows a running apply by "subagent"

#### Scenario: Prompt names several changes
- **WHEN** the prompt names two known changes
- **THEN** only the one nearest `openspec-apply-change` is marked, and none if tied

#### Scenario: Other tool or no skill name
- **WHEN** a tool call is not `Agent`, or its prompt does not contain `openspec-apply-change`
- **THEN** no card is marked

### Requirement: Subagent completion clears the running marker
The extension SHALL listen on `subagents:started`, `subagents:completed` and `subagents:failed` and, when a finish event's `description` equals that of the spawn it marked, SHALL end that marker's running state; a marker clears only when the files-only state differs from before, as for `activity-tracking`. When the main agent is idle and no matching finish event arrived, the card SHALL show "no progress yet" if the state is unchanged.

#### Scenario: Subagent finishes with progress
- **WHEN** `subagents:completed` arrives for the marked spawn and tasks were ticked
- **THEN** the marker clears and the card shows the new state

#### Scenario: Subagent fails
- **WHEN** `subagents:failed` arrives for the marked spawn and the state is unchanged
- **THEN** the card shows "no progress yet" and a Ready to apply card returns from Apply

#### Scenario: No finish event
- **WHEN** the main agent becomes idle, no matching finish event arrived and the state is unchanged
- **THEN** the card shows "no progress yet"

### Requirement: The subagent package is optional
The extension SHALL work fully without `@tintinweb/pi-subagents`: with it absent, the `Agent` tool never appears and no event arrives, and nothing SHALL fail. Only `tintinweb/pi-subagents` is supported; `nicobailon/pi-subagents` is not detected. The README SHALL name the companion with `pi install npm:@tintinweb/pi-subagents`, pi >= 1.1.0, and state that detection depends on its tool and event names, which may change between versions.

#### Scenario: Package absent
- **WHEN** pi runs without the subagent package
- **THEN** the board, widget and input-based detection work and no error appears

#### Scenario: Unsupported package
- **WHEN** a `subagent` tool call from `nicobailon/pi-subagents` occurs
- **THEN** no card is marked
