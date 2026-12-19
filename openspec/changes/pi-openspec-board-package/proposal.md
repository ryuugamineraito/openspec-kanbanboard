# Proposal

## Why

The read-only OpenSpec kanban board exists only as a Claude Code mod. The pi coding agent has the same need (see every change, its step, and whether an agent is working on it) and supports installable packages with extensions. Adding it as a second host reuses the column rules and CLI reading already built, and the user still moves work only by talking to the agent.

## What Changes

- Add an installable pi package: a `pi` key in a new root `package.json` pointing at `./pi/extension.ts`, installed with `pi install git:github.com/ryuugamineraito/openspec-kanbanboard` (or tried once with `pi -e ./pi/extension.ts`). The same repo keeps the Claude plugin.
- Show the board in pi as a persistent one-line widget under the editor with a count per column, plus a Claude-like read-only board panel above the editor that opens by itself (all columns as bordered, colored boxes, side by side on wide terminals; the chat stays readable and the editor keeps the keyboard; `/board` hides and shows it, `/board open` picks a change to read) and `/board <change>`, which opens a document view (Tasks, Proposal, Design, one tab per spec) rendered as markdown in an overlay that Esc closes. `/board all` shows all archived changes.
- Columns, derivation rules, the 5-newest Archived default with a show-all toggle, the unsupported-schema rule and the no-root hint are identical to the Claude board; they are reused by referencing `openspec-board` from change `claude-code-openspec-board-mod`, not re-specified.
- Move the host-independent code (`columns`, `openspec`, `docs`, `detect`, `style`) so both hosts share it: `openspec.ts` and `docs.ts` take injected `run(argv)` and `readFile(path)` instead of Claude's `$`. Behavior of the Claude plugin does not change and its 61 tests keep passing.
- Show a running marker from the session: the pi `input` event for an openspec skill command, and, when the optional companion package `tintinweb/pi-subagents` is installed, its `Agent` tool call and its `subagents:*` events. Same override as Claude (running apply on Ready to apply is drawn in Apply; other phases show a running line without moving the card).
- Document the optional companion `pi install npm:@tintinweb/pi-subagents` (pi >= 1.1.0) in the README. The package works without it.
- Out of scope (non-goals): any control that changes state; registering a tool; the `spec-driven`-only restriction is kept (other schemas are unsupported); support for `nicobailon/pi-subagents` (tool `subagent`, `tasks[].task`, `task:subagent:lifecycle`) because a breaking tool redesign is pending and its npm version (0.90) differs from its README (0.91); drag-and-drop; web UI.

## Capabilities

### New Capabilities
- `pi-board`: the pi widget, `/board` panel and document view over the shared read-only board rules, including no-root, unsupported-schema and no-UI behavior.
- `pi-activity-tracking`: running markers in pi from `input` events and from the optional `tintinweb/pi-subagents` tool and events.

### Modified Capabilities

## Impact

- New files: root `package.json` (minimal, `"private": true`, `pi` manifest), `pi/extension.ts` and pi UI/detection modules, stubs and tests. README gains a pi section.
- Refactored: `src/openspec.ts`, `src/docs.ts` and their callers in `src/register.ts` and tests (injected `run`/`readFile`). `src/columns.ts`, `src/detect.ts` and `src/style.ts` stay as they are.
- A root `package.json` must not break `claude plugin test .` or the Claude plugin; checked in tasks.
- Depends on the `openspec` CLI on PATH, pi (`@earendil-works/pi-coding-agent`) and, optionally, `@tintinweb/pi-subagents` v0.27.x. Pi extensions are not sandboxed and run with the user's permissions; this one runs read-only `openspec ... --json`, reads only the open change's own documents, writes nothing and registers no tool.
- The Claude capabilities `openspec-board` and `activity-tracking` are still in the in-flight change `claude-code-openspec-board-mod` (not yet in `openspec/specs/`), so this change has no delta on them.
