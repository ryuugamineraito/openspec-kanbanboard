# Proposal

## Why

OpenSpec work (explore, propose, apply, archive) is spread across change folders and CLI output, and handing a phase to another agent is done by typing instructions to the main agent each time. There is no at-a-glance view of every change, its phase and progress, or who is working on it. A Claude Code mod can draw a native board in the session and act inside it, which removes the need for a separate store or service.

## What Changes

- Add a Claude Code plugin implemented as a mod: a pane inside Claude Code that shows OpenSpec changes as a kanban board.
- Derive cards and columns from OpenSpec state read through `openspec ... --json` (one card per change; column from artifact completion and task progress). No `board.json` and no separate database.
- Let the user request the next phase for a card (a move button or hotkey) and pick the executor: the main agent or a Claude Code subagent. The mod turns the choice into a dispatch (prompt to the main session, or a subagent spawn).
- Add a Review column between Apply and Done. A change whose tasks are all complete lands in Review, and the user either approves it (stored locally, going stale if tasks change) or requests changes with feedback, which is dispatched so the agent adds tasks and the card returns to Apply.
- Show a transient "dispatched/running" state on a card with its executor, based on subagent and turn events, without changing the card's column until the files change.
- Out of scope for v1: web UI, pi coding agent support, free-form idea cards for explore, drag-and-drop (unless pointer events prove workable), multiple boards, launching independent `claude -p` sessions.

## Capabilities

### New Capabilities
- `openspec-board`: derive and display the board (cards = changes, columns = phase, task progress) from OpenSpec CLI state inside Claude Code.
- `phase-dispatch`: request a phase for a change, choose the executor (main agent or subagent), and track the dispatched work on the card.

### Modified Capabilities

## Impact

- New plugin code: `.claude-plugin/plugin.json`, `hooks/hooks.json` with a `modules` entry, and the mod's JavaScript or TypeScript. No existing code is affected.
- Depends on the `openspec` CLI being on PATH and on the Claude Code mods API (terminal v2.1.287+, desktop Code tab local sessions from v2.1.286; later features need newer versions).
- Mods are not sandboxed and run with the user's permissions, so the mod's reach (process, fs, prompt submission) must stay narrow and be documented.

## Open Questions

Resolved from the mods docs and the OpenSpec CLI (see design.md): drag is not available, so buttons are the interaction; dispatch goes through `$.prompt.submit` without `asUser`; columns are Propose, Ready to apply, Apply, Review, Done and a hidden Archived (Review is the verify step, with a locally stored approval) and only the `spec-driven` schema; a dispatch that makes no progress leaves the card in place with a "no progress yet" note.

Still open:
- Whether `turn.complete` fires when a subagent stops, and what `$.prompt.submit` returns on success.
- Whether `$.clock.every` runs while the pane is closed.
- The `claude-code.d.ts` type declarations were not readable and should be checked during implementation.
