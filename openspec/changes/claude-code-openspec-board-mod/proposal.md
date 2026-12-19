# Proposal

## Why

OpenSpec work (explore, propose, apply, archive) is spread across change folders and CLI output, and there is no at-a-glance view of every change, which step it is in, and whether an agent is working on it right now. A Claude Code mod can draw a native board in the session, which removes the need for a separate store or service. The user already asks the main agent in conversation to move work forward, so the board only has to show where each change is; it does not need controls of its own.

## What Changes

- Add a Claude Code plugin implemented as a mod: a `/board` pane that shows OpenSpec changes as a kanban board. The board is read-only: it has no button that starts a phase, approves a change or initializes OpenSpec. The user asks the agent, and the card follows.
- Derive cards and columns from OpenSpec state read through `openspec ... --json` (one card per change; column from artifact completion and task progress). No `board.json` and no separate database.
- Columns are Propose, Ready to apply, Apply, Review, Done and a hidden Archived (shown with a display-only toggle). A change whose tasks are all complete lands in Review until it is approved.
- Show a running indication on a card from what the agent does in the session: the apply skill or a subagent applying a named change, and the propose, update-change, sync-specs and archive-change skills. The column still follows the files; only a running apply on a Ready to apply card is drawn in Apply. After a main-session turn with no state change the card says "no progress yet".
- Give the agent a `board_approve` tool for approving a change in Review. Claude Code asks the user for permission on every call, and the approval is recorded only if the user allows it. This is the only way to approve.
- Clicking a card opens a read-only document view in the same pane: tabs for Tasks, Proposal, Design and each spec file, rendered as markdown, with a Back button. It reads only the files the CLI reports for that change and only inside the change's folder; archived and unsupported cards show a not-shown message.
- With no OpenSpec root, show the CLI's message and a hint to ask the agent to run `openspec init`.
- Out of scope: any control that changes a change's state (phase buttons, executor choice, request-changes form, approve button, initialize button), prompts or subagents started by the board, web UI, pi coding agent support, free-form idea cards, drag-and-drop, multiple boards, launching independent `claude -p` sessions.

## Capabilities

### New Capabilities
- `openspec-board`: derive and display the read-only board (cards = changes, columns = phase, task progress, styling) from OpenSpec CLI state inside Claude Code.
- `activity-tracking`: show running indications on cards from what the agent does in the session, and record approvals through the agent's approval tool after the user's permission.

### Modified Capabilities

## Impact

- New plugin code: `.claude-plugin/plugin.json`, `hooks/hooks.json` with a `modules` entry, and the mod's TypeScript. No existing code is affected.
- Depends on the `openspec` CLI being on PATH and on the Claude Code mods API (terminal v2.1.287+, desktop Code tab local sessions from v2.1.286; later features need newer versions).
- Mods are not sandboxed and run with the user's permissions. This one runs `openspec` to read state, reads only the open change's own documents with `$.fs.read`, and writes only to its own store (approvals and transient markers); it submits no prompts.

## Open Questions

- Whether `turn.complete` fires when a subagent stops; it affects only how soon "no progress yet" appears.
- Whether `$.clock.every` runs while the pane is closed; the mod guards for it either way.
- Whether the `ask` from `tool.check` is honored under a permissive permission mode or an "always allow" rule (unverified, see design decision 12).
