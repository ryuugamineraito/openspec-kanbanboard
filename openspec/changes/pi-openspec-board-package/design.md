# Design

## Context

The repo holds a Claude Code mod (see change `claude-code-openspec-board-mod`, capabilities `openspec-board` and `activity-tracking`). This change adds pi (`@earendil-works/pi-coding-agent`) as a second host. Facts from research were checked against the real pi 1.10.0 types and docs and tintinweb 0.27.0 source (see "Verified pi API" below, which wins over this list where they differ):

- A pi extension is a TypeScript module `export default function (pi: ExtensionAPI)`, loaded by jiti with no build step.
- `pi.registerCommand(name, { description, handler(args, ctx) })` registers a command. `pi.exec(command, args, { cwd, timeout })` (no shell) returns `{ stdout, stderr, code, killed, truncated }`.
- UI: `ctx.ui.setWidget(key, string[] | factory, { placement: "belowEditor" })`, `ctx.ui.setStatus(key, text)`, `ctx.ui.custom(factory, { overlay: true })` with components `Text`, `Markdown`, `Box`, `Container`, `SelectList`. A component has `render(width): string[]`, `handleInput(data)` and `invalidate()`; keys are matched with `keybindings.matches`.
- Events: `session_start`, `session_shutdown`, `input` (text, source), `tool_call` (toolName, input), `agent_start`/`agent_end`, `turn_start`/`turn_end`, `tool_execution_*`. `ctx.hasUI` is false in print/json mode and UI calls are no-ops, but it is TRUE in rpc mode, where `custom()` returns `undefined`; use `ctx.mode === "tui"` to guard `custom()` and component widgets.
- Pi has no built-in subagents and no skill event. Skills run as `/skill:<name> <args>` typed input.
- Optional companion `tintinweb/pi-subagents` (npm `@tintinweb/pi-subagents` v0.27.x, pi >= 1.1.0): tool `Agent` with `prompt`, `description`, `subagent_type`, `run_in_background`; events on `pi.events`: `subagents:started`, `subagents:completed`, `subagents:failed` (payload `id`, `type`, `description`, `status`, plus more). `subagent_type` and `description` are required parameters; `run_in_background` defaults to true.
- pi 1.10.0 and the tintinweb package are now installed on the developer machine (the user installed them), so real-session checks can be run.

## Goals / Non-Goals

**Goals:**
- Same read-only board in pi, with the same column rules, from one shared core.
- Works without any companion package; the subagent integration is optional.
- A small extension with the same narrow reach as the Claude mod.

**Non-Goals:**
- Any control that changes a change's state; a registered tool; prompts or subagents started by the board.
- `nicobailon/pi-subagents` support: it uses tool `subagent`, `tasks[].task` and `task:subagent:lifecycle`, a breaking tool redesign is pending, and its npm version (0.90) differs from its README (0.91). Revisit when it settles.
- Schemas other than `spec-driven`; web UI; drag-and-drop.

## Decisions

**1. Pi package, not a mod.** A `pi` key in the root `package.json`, e.g. `{"pi":{"extensions":["./pi/extension.ts"]}}`, installed with `pi install git:github.com/ryuugamineraito/openspec-kanbanboard` and tried once with `pi -e ./pi/extension.ts`. The root has no `package.json` today; the new one is minimal (`name`, `private: true`, the `pi` key, no dependencies, no scripts) so it adds nothing for `claude plugin test .` to pick up. Task 3 checks how bun resolves tests and that `claude plugin test .` and `claude plugin validate` still pass. Pi's own packages (`@earendil-works/pi-coding-agent`, tui types) are provided by pi at runtime; they are not added as dependencies.

**2. Shared core, behavior-preserving refactor.** `columns.ts`, `detect.ts` and `style.ts` are already host independent. `openspec.ts` and `docs.ts` take Claude's `$` today; they change to take injected `run(argv: string[]) => Promise<{exitCode:number;stdout:string;stderr:string}>` and `readFile(path: string) => Promise<string>`. Claude passes thin adapters over `$.process.run` and `$.fs.read`; pi passes adapters over `pi.exec` (mapping `code` to `exitCode`) and `node:fs/promises`. Error handling is moved as is: a thrown `run` is "OpenSpec not available", a non-zero exit parses the CLI's JSON error (including the no-root case), a read failure becomes error text. Because it is behavior-preserving, no requirement of the Claude capabilities changes, so there is no delta spec on them (they are also still in-flight, not in `openspec/specs/`). The 61 Claude tests are the check and must stay green with the same assertions.

**3. Pure core, two thin hosts.** A host supplies `run`, `readFile` and a way to draw. The pi code is a pure formatting layer (`widgetLine(cards)`, card and tab lines, bar from `style.ts`) plus thin pi glue, so most pi tests need no pi stub. Shortcut: the pi glue is not shared with the Claude register code; upgrade if a third host appears.

**4. Widget plus overlay (list part superseded by decision 11).** The widget is `ctx.ui.setWidget("openspec-board", [line], { placement: "belowEditor" })` with one plain-text line such as `Apply 2 · Review 1` (empty columns omitted; an empty-board, no-root or error text otherwise). It is text only so it reads the same on any theme. `/board` calls `ctx.ui.custom(factory, { overlay: true })` with a component that draws columns and cards, a bar and the `x/y` text, and an in-overlay document view: tab row (Tasks, Proposal, Design, one per spec, selected tab by label), then the selected file through pi's `Markdown` component. Keys: up/down to move between cards or scroll the document, enter to open a card, left/right (or tab) to switch tabs, `a` to toggle all archived, Esc to leave the document view and then close. The overlay has no key that changes a change. `Markdown` is available (`new Markdown(text, 1, 0, getMarkdownTheme())`, see Verified pi API). `ScrollView` exists but needs layout wiring, so the document view slices the `Markdown` output lines itself by a scroll offset (shortcut: manual line slicing, upgrade to `ScrollView` if needed). Keys are matched with `keybindings.matches(data, "tui.select.up" | "tui.select.down" | "tui.select.confirm" | "tui.select.cancel")` and `matchesKey(data, "left")` etc. The overlay is opened only when `ctx.mode === "tui"`.

**5. Refresh (the overlay poll is now the panel poll, decision 11).** Pi has no timer API, so the extension uses plain `setInterval` (`.unref()`ed), started in `session_start` (never in the factory, per pi's docs) and cleared in an idempotent `session_shutdown` handler. While the overlay is open it polls every few seconds and stops on close. The widget refreshes on `agent_end` and `turn_end` and on a slow interval (about 30 s) only while the session is active; nothing is started when `ctx.hasUI` is false; string-array widgets are also fine in rpc mode, the overlay is not. Redraw happens only when the computed board changes. Shortcut: the intervals are hardcoded, upgrade if users ask for settings.

**6. Activity detection.** The marker model is `activity-tracking`'s: one per change, running/"no progress yet", the files-only signature clears it, only a running apply on Ready to apply overrides the column, markers cleared at `session_start`.
- Input: an `input` handler (observe only, never transform or handle the input) checks `text` starts with `/skill:<name>` for the five openspec skills and takes the final whitespace token as the change name, accepted only if it is a known change (loaded on demand like Claude).
- Subagents: a `tool_call` handler for `toolName === "Agent"` applies `changeFromSpawnPrompt(input.prompt, names)` from `detect.ts` unchanged (nearest-name rule, requires `openspec-apply-change`). It records the call's `description` and the marker. `pi.events.on("subagents:started"|"completed"|"failed", (data: unknown) => ...)` match on `description` (the payload is typed `unknown`: validate fields; `pi.events.on` returns an unsubscribe function to call at shutdown). Payloads with `parentAgentId` or `workflowId` are nested or workflow agents and are ignored. If no matching event arrives, then after `agent_end` with unchanged state the marker becomes "no progress yet", as in Claude. Handlers never block or modify the tool call and swallow errors.
- The `subagents:*` payload (`SubagentInfo`) has `id`, `type`, `description`, `status`, but the `tool_call` event fires before the agent exists, so no `id` is known at spawn; the link is `description`, copied verbatim from the tool parameter. Two parallel spawns with the same description may mix up. Accepted: the files-only signature still decides clearing.

**7. Narrow reach.** Only `openspec list [--archived] --json` and `openspec status --change <name> --json` run, through `pi.exec` with an argv array and the name as one element. Only paths from `status --json` that pass `insideRoot` (including `../` and prefix-sibling cases) are read. The extension writes nothing and registers no tool; its only command is `/board`. Pi extensions are not sandboxed and run with the user's permissions; the README says so.

**8. No-UI safety.** Every UI call is guarded by `ctx.hasUI`, and `custom()` and component factories by `ctx.mode === "tui"`; the `/board` handler returns early without `hasUI` (in rpc mode it does nothing but `notify`), and no timers or widget are started without `hasUI`. This is tested with a stub whose `hasUI` is false.

**9. Tests without pi.** A small stub of `ExtensionAPI` and `ctx.ui` records `registerCommand`, `on`, `events.on`, `setWidget`, `setStatus` and `custom` calls and draws component output to strings, then fires fake events (`input`, `tool_call`, `subagents:*`, `session_start`, `session_shutdown`, `turn_end`, `agent_end`). Core unit tests keep running through the refactored injected functions with fake `run`/`readFile`. The stub is built from the real `.d.ts` read in task 1, so it only claims what the types say. Real-session checks (group 9) can use the installed pi, e.g. `pi -p --no-session -ne -e ./pi/extension.ts` for print mode, and tmux for the TUI.

**10. Companion docs.** The README names `tintinweb/pi-subagents` as optional (`pi install npm:@tintinweb/pi-subagents`, pi >= 1.1.0) and says detection depends on its tool and event names, which may change.

**11. Panel instead of list overlay.** The card list overlay is removed. Reason, from a user report with a screenshot: an overlay is drawn on top of the conversation and takes the keyboard while it is open, so the chat can neither be read nor answered. The list is now a panel: `/board` toggles `ctx.ui.setWidget("openspec-board-panel", ..., { placement: "aboveEditor" })`, which pushes the chat up and leaves the editor focused. Consequences: (a) cards cannot be selected with the keyboard in a panel, so the keyboard-navigated list (up/down, enter, the `a` key) was removed and documents are opened by name, `/board <change>`, with Tab completion from `getArgumentCompletions` (`all`, active and archived names); (b) `/board all` replaces the `a` key; (c) while the panel is open the one-line summary under the editor is hidden, since the headers carry the same counts, and it returns on close; (d) the panel redraws on the same triggers as the widget and polls every 3 s only while open (unref'd, cleared on close and in `session_shutdown`); (e) pi cuts a `string[]` widget at 10 lines (`MAX_WIDGET_LINES`, seen in pi 1.10.0 `interactive-mode.js`), so in the TUI the panel is a small component widget (`render` returns the lines, cap 16) and in rpc mode a `string[]` (cap 10); over the cap the last cards are dropped (archived first, never a header) and a final line says `... N more (use /board <change> to read one)`. Documents keep the overlay, because a document needs the whole width and scrolling and is short-lived: Esc closes it itself, there is no list to go back to, and the bottom-center placement decision (anchor `bottom-center`, margin bottom 6, rows minus 6) is kept. It opens only for `ctx.mode === "tui"`; an unknown name gives `Unknown change: <name>`.

## Risks / Trade-offs

- [UI signatures] -> VERIFIED in the installed pi 1.10.0 `.d.ts` (read only); see Verified pi API.
- [`subagents:*` events carry `description`, equal to the `Agent` call's `description`] -> VERIFIED in source; fallback is "no progress yet" after the main agent is idle; timing checked in a real session.
- [`tool_call` for `Agent` has `input.prompt`; `tool_call` fires before execution, hence before `subagents:started`] -> types and docs verified; real-session check of the order.
- [Whether `setInterval` keeps pi alive] -> unverified; timers are `unref()`ed, started in `session_start` and cleared in `session_shutdown`.
- [Skill detection depends on the user typing `/skill:...`; an agent loading a skill by itself is missed] -> The card shows the real state from the files; only the early running hint is lost.
- [Tintinweb event or tool names change between versions] -> Detection is isolated in one module, documented in the README, and fails soft (no marker).
- [Root `package.json` interferes with the Claude plugin or its tests] -> Minimal private manifest and an explicit check in task 3.
- [Extensions are unsandboxed] -> Narrow reach (decision 7), documented.
- [Project-level pi settings need project trust] -> README notes that a project-scoped install needs trust.
- [Markdown rendering, overlay scrolling and keys behave differently in real pi] -> Only the stub tests them; real-session tasks check.

## Open Questions

- Answered: signatures, `Markdown` and event typings are verified; `subagents:*` payloads can only be matched by `description` at spawn time.
- Still open: event order of `tool_call` vs `subagents:started` and `setInterval` behavior, both for a real session.

## Verified pi API

Read from pi 1.10.0 (`.../@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`, `docs/extensions.md`, `docs/tui.md`, and `@earendil-works/pi-tui` `.d.ts`) and `@tintinweb/pi-subagents` 0.27.0 (`src/index.ts`, `src/subagent-info.ts`, README). Nothing was executed.

**Extension shape and imports.** `export default function (pi: ExtensionAPI)`. Importable (mapped to pi's own copies, never put in `dependencies`): `@earendil-works/pi-coding-agent` (types, `getMarkdownTheme`), `@earendil-works/pi-tui` (`Markdown`, `Text`, `Box`, `Container`, `SelectList`, `ScrollView`, `matchesKey`, `Key`, `truncateToWidth`, `visibleWidth`, `wrapTextWithAnsi`, type `Component`), `@earendil-works/pi-ai`, `typebox`. Do not start timers or processes in the factory; start them in `session_start`.

**ExtensionAPI.**
- `on(event, handler: (event, ctx: ExtensionContext) => Promise<R|void>|R|void): () => void` (returns an unsubscribe). Events used: `"session_start"` (`{type, reason: "startup"|"reload"|"new"|"resume"|"fork", previousSessionFile?}`), `"session_shutdown"` (`{type, reason: "quit"|"reload"|"new"|"resume"|"fork", targetSessionFile?}`), `"agent_end"` (`{type, messages}`), `"turn_end"` (`{type, turnIndex, message, toolResults, ...}`), `"input"`, `"tool_call"`.
- `registerCommand(name: string, { description?, getArgumentCompletions?, handler: (args: string, ctx: ExtensionCommandContext) => Promise<void> })`. The handler must return a promise.
- `exec(command: string, args: string[], options?: { signal?, timeout?, cwd?, maxBuffer? }): Promise<{ stdout, stderr, code: number, killed: boolean, truncated: boolean }>`. No shell. `code` (not `exitCode`) is 128+signal when killed. A missing binary is expected to reject or give a non-zero code (unverified which).
- `events: EventBus` = `{ emit(channel: string, data: unknown): void; on(channel: string, handler: (data: unknown) => void): () => void }`.

**Context.** `ctx.hasUI: boolean` (true in tui and rpc, false in print and json), `ctx.mode: "tui"|"rpc"|"json"|"print"`, `ctx.cwd: string`, `ctx.ui: ExtensionUIContext`. In rpc mode `custom()` returns `undefined` and component factories are ignored.

**ctx.ui.**
- `setWidget(key: string, content: string[] | undefined, options?: { placement?: "aboveEditor" | "belowEditor" }): void`; the default placement is `aboveEditor`, so `belowEditor` must be passed. Overload with factory `(tui: TUI, theme: Theme) => Component & { dispose?() }`. `undefined` removes it.
- `setStatus(key: string, text: string | undefined): void` (footer status; `undefined` clears).
- `notify(message: string, type?: "info"|"warning"|"error"): void`.
- `custom<T>(factory: (tui: TUI, theme: Theme, keybindings: KeybindingsManager, done: (result: T) => void) => (Component & { dispose?() }) | Promise<...>, options?: { overlay?: boolean; overlayOptions?: OverlayOptions | (() => OverlayOptions); onHandle?: (h: OverlayHandle) => void; blocked? }): Promise<T>`. `OverlayOptions` has `width`, `minWidth`, `maxHeight` (number or `"50%"`), `anchor`, `row`, `col`, `margin`, `visible`, `nonCapturing`. The promise resolves when `done(result)` is called.

**Component** (`@earendil-works/pi-tui`): `render(width: number): readonly string[]` (every line must fit `width`; do not mutate returned arrays), `handleInput?(data: string): void`, `invalidate(): void` (required). Keys: `keybindings.matches(data, id)` with ids such as `"tui.select.up"`, `"tui.select.down"`, `"tui.select.pageUp"`, `"tui.select.pageDown"`, `"tui.select.confirm"`, `"tui.select.cancel"`; or `matchesKey(data, "escape" | "left" | "right" | "tab" | ...)`.
- `new Markdown(text: string, paddingX: number, paddingY: number, theme: MarkdownTheme, defaultTextStyle?, options?)`; theme from `getMarkdownTheme()` (pi-coding-agent). `new Text(text?, paddingX?, paddingY?, bgFn?)`, `new Box(paddingX?, paddingY?, bgFn?)`, `Container` with `addChild`.

**Events.**
- `InputEvent`: `{ type: "input", text: string, images?, source: "interactive"|"rpc"|"extension", streamingBehavior?: "steer"|"followUp" }`. It fires before skill expansion, so `/skill:foo args` arrives as raw text. Return `{ action: "continue" }` (or nothing) to leave it alone.
- `ToolCallEvent`: `{ type: "tool_call", toolCallId: string, parentToolCallId?: string, toolName: string, input: Record<string, unknown> }` (custom tools); it fires before execution and `input` is mutable (we never mutate). Return value `ToolCallEventResult` (block) is never returned.

**tintinweb Agent tool** (registered name `Agent`): required `prompt: string`, `description: string`, `subagent_type: string`; optional `name`, `model`, `thinking`, `max_turns`, `run_in_background` (default true, not false), `resume` (agent id), `isolated`, `inherit_context`, plus isolation and schedule params. Peer dependency `@earendil-works/pi-coding-agent >=1.1.0`.

**tintinweb events** (on `pi.events`, payload `SubagentInfo`, flat): `id: string`, `type: string`, `description: string` (verbatim from the tool call), `status`, `depth`, `parentAgentId?`, `workflowId?`, `startedAt`, `completedAt?`, `durationMs`, `toolUses`, `result?`, `error?`, and more. `subagents:started` fires when the agent transitions to running (including queued to running, foreground and background); `subagents:completed` on success; `subagents:failed` when status is `error`, `stopped` or `aborted`. `subagents:created` (top-level background spawn) and nested or workflow agents (with `parentAgentId` or `workflowId`) also emit. Matching a spawn to its finish: the `tool_call` event happens before the agent exists, so only `description` is available at spawn (no `id`); events carry `description` and `id`, so after `started` the marker can switch to matching by `id`.

## Verified in a real session (pi 1.10.0, tintinweb 0.27, tmux and rpc)

- Layout of the code: `pi/board.ts` holds all logic (`createExtension(deps)`), `pi/extension.ts` is the entry that injects `Markdown`, `matchesKey`, `getMarkdownTheme` and `node:fs/promises`. Reason: `claude plugin test .` loads every file a test imports and rejects `node:` imports, dynamic `import()` and unresolvable packages, so the logic cannot import pi's packages.
- `pi.exec` for a missing binary does NOT reject: it resolves with `code: 1` and `stderr: "spawn openspec ENOENT"`. The adapter turns an ENOENT stderr into a thrown error so the board says "OpenSpec not available".
- An overlay is composited over the screen with no background (it also captures the keyboard, which is why the card list left the overlay, decision 11): lines must be padded to the full width (the component frames and pads every line), otherwise the screen behind shows through.
- A first run in a folder shows a "Trust project folder?" prompt before extensions load.
- Event order for an `Agent` call (tintinweb, `run_in_background: false`): `input`, `tool_call Agent`, `subagents:started`, `subagents:completed`, `agent_end`. `description` is identical in the tool call and the events; `parentAgentId` and `workflowId` were undefined for a top-level spawn. `subagents:created` was not seen for a foreground spawn.
- In the TUI, `session_shutdown` cleared the interval and the widget; pi exited on Ctrl+D with the unref'd timers. `/reload` re-registered `/board` and redrew one widget.
- Panel (pi 1.10.0, tmux): `/board` shows the panel above the editor with the startup text still visible above it and the summary hidden; text typed while it is open reaches the editor; a second `/board` closes it and restores the summary; `/board all` lists 6 archived instead of 5; `/board zero-a` opens the documents overlay (PageDown scrolls, Esc closes); `/board nonexistent` notifies `Unknown change: nonexistent`; in a folder without an OpenSpec root the panel shows the CLI message and the `openspec init` hint; after `/reload` one summary line and a working `/board`. After typing `/board` pi shows a command menu, and the first Enter only accepts the completion: a second Enter runs it when the command has an argument completion (`/board all`).
- pi cuts a `string[]` widget at 10 lines: with a 16-line cap the panel was cut in the first real run, hence the component widget in the TUI.
