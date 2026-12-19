import { expect, test } from 'claude-code/testing'
import { createExtension } from './board.ts'
import { K, makeStub, strip } from './stub.ts'

const PANEL = 'openspec-board-panel'
const load = (o?: Parameters<typeof makeStub>[0], setup?: (s: ReturnType<typeof makeStub>) => void) => {
  const s = makeStub(o)
  setup?.(s)
  createExtension({ setInterval: s.setInterval, clearInterval: s.clearInterval, readFile: s.readFile })(s.pi)
  return s
}
const widget = (s: ReturnType<typeof makeStub>) => s.widgets.filter((w) => w.lines).at(-1)?.lines?.[0]
// The panel opens by itself; `start` hides it again so the older tests keep reading the summary line, `open` keeps it.
const open = async (s: ReturnType<typeof makeStub>) => (await s.fire('session_start', { reason: 'startup' }), await s.flush())
const start = async (s: ReturnType<typeof makeStub>) => {
  await open(s)
  if (s.live[PANEL]) await s.commands.board.handler('', s.ctx)
  await s.flush()
}
const panel = (s: ReturnType<typeof makeStub>) => s.live[PANEL]
const board = async (s: ReturnType<typeof makeStub>, arg = '') => {
  void s.commands.board.handler(arg, s.ctx)
  await s.flush()
}
const docs = board // /board <change> opens the documents overlay (resolves only when it closes)
const keys = async (s: ReturnType<typeof makeStub>, ...ks: string[]) => {
  for (const k of ks) s.comp.handleInput(k)
  await s.flush()
}
// The framed overlay without its border and padding.
const screen = (s: ReturnType<typeof makeStub>, w = 80) => (s.comp.render(w) as string[]).slice(1, -1).map((l) => l.slice(2, -2).trimEnd())
const five = (s: ReturnType<typeof makeStub>) => {
  s.projects.a = { completed: 1, total: 3 }
  s.projects.b = { completed: 2, total: 3 }
  s.projects.c = { completed: 3, total: 3 }
  s.projects.d = { completed: 0, total: 3 }
}

test('registers /board and no tool', () => {
  const s = load()
  expect(Object.keys(s.commands)).toEqual(['board'])
  expect(s.tools).toEqual([])
})

test('widget: plain counts under the editor, updated on turn end', async () => {
  const s = load(undefined, five)
  await start(s)
  expect(s.widgets.at(-1)).toEqual({ key: 'openspec-board', lines: ['Ready to apply 1 · Apply 2 · Review 1'], placement: 'belowEditor' })
  expect(widget(s)).not.toMatch(/\x1b/)
  s.projects.a.completed = 3
  await s.fire('turn_end')
  await s.flush()
  expect(widget(s)).toBe('Ready to apply 1 · Apply 1 · Review 2')
})

test('widget: empty board, no root, missing CLI', async () => {
  let s = load()
  await start(s)
  expect(widget(s)).toBe('OpenSpec: no changes')
  s = load(undefined, (x) => (x.noRoot = true))
  await start(s)
  expect(widget(s)).toContain('no root')
  s = load(undefined, (x) => (x.missing = true))
  await start(s)
  expect(widget(s)).toContain('OpenSpec not available')
  s = load(undefined, (x) => (x.missing = 'code'))
  await start(s)
  expect(widget(s)).toContain('unavailable')
  expect(widget(s)).toContain('OpenSpec not available')
})

test('slow interval redraws; shutdown stops every timer and is idempotent', async () => {
  const s = load(undefined, five)
  await start(s)
  expect(s.timers.filter((t) => !t.cleared).map((t) => [t.ms, t.unrefd])).toEqual([[30000, true]])
  s.projects.d.completed = 1
  await s.tick(30000)
  expect(widget(s)).toBe('Apply 3 · Review 1')
  await s.fire('session_shutdown')
  await s.fire('session_shutdown')
  expect(s.timers.every((t) => t.cleared)).toBe(true)
  expect(s.widgets.at(-1)?.lines).toBeUndefined()
  const n = s.execs.length
  await s.fire('turn_end')
  await s.flush()
  expect(s.execs.length).toBe(n) // nothing runs after shutdown
})

test('no UI (print/json): nothing drawn, no timer, no exec, /board returns', async () => {
  for (const mode of ['print', 'json'] as const) {
    const s = load({ hasUI: false, mode }, five)
    await start(s)
    await s.fire('input', { text: '/skill:openspec-apply-change d', source: 'interactive' })
    await s.fire('agent_end')
    await s.commands.board.handler('', s.ctx)
    await s.fire('session_shutdown')
    expect([s.widgets.length, s.timers.length, s.execs.length, s.customs.length, s.notifies.length]).toEqual([0, 0, 0, 0, 0])
  }
})

test('rpc: widget is drawn, /board toggles the panel widget and never opens a component', async () => {
  const s = load({ mode: 'rpc' }, five)
  await start(s)
  expect(widget(s)).toContain('Apply 2')
  await board(s)
  expect(s.customs).toEqual([])
  expect(panel(s)).toContain('Apply (2)')
  await board(s, 'a')
  expect(s.customs).toEqual([])
  expect(s.notifies).toEqual(['Documents open only in the terminal UI'])
})

test('panel cap (10 as a string[] outside the TUI, where pi cuts widgets at 10 lines)', async () => {
  const s = load({ mode: 'rpc' }, (x) => {
    five(x)
    x.archived.push(...Array.from({ length: 5 }, (_, i) => `2026-01-0${i + 1}-old`))
  })
  await start(s)
  await board(s)
  expect(panel(s).length).toBe(10)
  expect(panel(s).at(-1)).toBe('... 4 more (use /board <change> to read one)')
})

test('panel: live update on events and on the poll while open', async () => {
  const s = load(undefined, five)
  await start(s)
  await board(s)
  s.projects.a.completed = 3
  await s.fire('turn_end')
  await s.flush()
  expect(panel(s).join('\n')).toContain('Review (2)')
  s.projects.d.completed = 3
  await s.tick(3000)
  expect(panel(s).join('\n')).toContain('Review (3)')
  await s.fire('input', { text: '/skill:openspec-apply-change b', source: 'interactive' })
  await s.flush()
  expect(panel(s).join('\n')).toContain('running: Apply by main agent')
  expect(s.live['openspec-board']).toBeUndefined() // the summary stays hidden while the panel is open
})

test('shutdown clears the panel and every timer, idempotently', async () => {
  const s = load(undefined, five)
  await start(s)
  await board(s)
  await s.fire('session_shutdown')
  await s.fire('session_shutdown')
  expect(s.live).toEqual({})
  expect(s.timers.every((t) => t.cleared)).toBe(true)
})

test('/board completions: all plus known change names, active and archived', async () => {
  const s = load(undefined, (x) => {
    five(x)
    x.archived.push('2026-01-01-old')
  })
  await start(s)
  const names = async (p: string) => (await s.commands.board.getArgumentCompletions(p)).map((i: any) => i.value)
  expect(await names('')).toEqual(['open', 'all', 'a', 'b', 'c', 'd', '2026-01-01-old'])
  expect(await names('2026')).toEqual(['2026-01-01-old'])
  expect(await names('z')).toEqual([])
})

test('/board <unknown> notifies and opens nothing', async () => {
  const s = load(undefined, five)
  await start(s)
  await board(s, 'nonexistent')
  expect(s.notifies).toEqual(['Unknown change: nonexistent'])
  expect(s.customs).toEqual([])
  expect(panel(s)).toBeUndefined()
})

test('/board <change>: documents overlay with tabs and scroll, esc closes it and stops its poll', async () => {
  const long = Array.from({ length: 80 }, (_, i) => `line ${i}`).join('\n')
  const s = load({ rows: 20 }, (x) => {
    x.projects.a = { completed: 1, total: 3, docs: { 'proposal.md': '# P', 'design.md': '# D', 'tasks.md': long, 'specs/one/spec.md': 'S1', 'specs/two/spec.md': 'S2' } }
  })
  await start(s)
  await docs(s, 'a')
  expect(s.customs[0]).toEqual({ overlay: true, overlayOptions: { width: '90%', maxHeight: '85%', anchor: 'bottom-center', margin: { bottom: 6 } } })
  let v = screen(s)
  expect(v[0]).toBe('a')
  expect(v[1]).toBe('[Tasks]  Proposal  Design  one  two')
  expect(v[3]).toBe('line 0')
  await keys(s, K.down, K.down, K.down)
  expect(screen(s)[3]).toBe('line 3')
  await keys(s, K.pgdn)
  expect(screen(s)[3]).toBe('line 9')
  await keys(s, K.right)
  expect(screen(s)[1]).toBe('Tasks  [Proposal]  Design  one  two')
  expect(screen(s)[3]).toBe('# P')
  expect(panel(s)).toBeUndefined() // the panel is not opened by it
  await keys(s, K.esc)
  expect(s.done).toEqual({ value: undefined })
  expect(s.timers.filter((t) => t.ms === 3000).every((t) => t.cleared)).toBe(true)
})

test('documents overlay: scroll is clamped to the document and bounded by the screen', async () => {
  const s = load({ rows: 20 }, (x) => {
    x.projects.a = { completed: 1, total: 3, docs: { 'tasks.md': Array.from({ length: 40 }, (_, i) => `l${i}`).join('\n') } }
  })
  await start(s)
  await docs(s, 'a')
  for (let i = 0; i < 20; i++) await keys(s, K.pgdn)
  const v = screen(s)
  expect(v.at(-2)).toBe('l39')
  expect(v.length).toBeLessThanOrEqual(14)
})

test('documents overlay: only files inside the change, error text on unreadable; archived not read', async () => {
  const s = load(undefined, (x) => {
    x.projects.a = { completed: 1, total: 3, docs: { 'tasks.md': 'T' } }
    x.archived.push('2026-01-01-old')
  })
  const base = s.pi.exec.bind(s.pi)
  s.pi.exec = async (c: string, a: string[], o: unknown) => {
    const r = await base(c, a, o)
    if (a[0] !== 'status') return r
    const j = JSON.parse(r.stdout)
    j.artifactPaths.design = { existingOutputPaths: ['/work/openspec/changes/a/../secret.md', '/work/openspec/changes/a-evil/design.md', '/work/openspec/changes/a/design.md'] }
    return { ...r, stdout: JSON.stringify(j) }
  }
  await start(s)
  await docs(s, 'a')
  expect(screen(s)[1]).toBe('[Tasks]  Design')
  await keys(s, K.right)
  expect(screen(s).join('\n')).toContain('Could not read /work/openspec/changes/a/design.md: ENOENT')
  expect(s.reads.every((p) => p.startsWith('/work/openspec/changes/a/'))).toBe(true)
  await keys(s, K.esc)
  await docs(s, '2026-01-01-old') // archived: found through the archived list, not loaded as a card
  expect(screen(s).join('\n')).toContain('Documents are not shown for archived changes.')
  expect(s.reads.length).toBe(2)
})

test('read-only: shell characters stay one argv element; only list/status run', async () => {
  const s = load(undefined, (x) => (x.projects['a b; rm -rf /'] = { completed: 0, total: 1 }))
  await start(s)
  expect(s.execs.every((e) => e.cmd === 'openspec' && ['list', 'status'].includes(e.args[0]))).toBe(true)
  expect(s.execs.find((e) => e.args[0] === 'status')?.args).toEqual(['status', '--change', 'a b; rm -rf /', '--json'])
})

const drive = async (s: ReturnType<typeof makeStub>) => (await start(s), s)
const marker = async (s: ReturnType<typeof makeStub>) => {
  await board(s)
  const t = strip(panel(s).join('\n'))
  await board(s) // close again
  return t
}

test('input: /skill:openspec-apply-change on Ready to apply shows running Apply by main agent', async () => {
  const s = await drive(load(undefined, five))
  await s.fire('input', { text: '/skill:openspec-apply-change d', source: 'interactive' })
  await s.flush()
  expect(widget(s)).toBe('Apply 3 · Review 1')
  expect(await marker(s)).toMatch(/Apply \(3\)[^]*│ d  [#.]+ 0\/3  running: Apply by main agent/)
})

test('input: other phase shows a running line without moving; unknown, bare and mid-sentence mark nothing', async () => {
  const s = await drive(load(undefined, five))
  await s.fire('input', { text: '/skill:openspec-archive-change a', source: 'interactive' })
  await s.flush()
  expect(widget(s)).toBe('Ready to apply 1 · Apply 2 · Review 1')
  expect(await marker(s)).toContain('running: Archive by main agent')
  const t = await drive(load(undefined, five))
  for (const text of ['/skill:openspec-apply-change nope', '/skill:openspec-apply-change', 'use /skill:openspec-apply-change d', '/skill:grill d', 'hello'])
    await t.fire('input', { text, source: 'interactive' })
  await t.flush()
  expect(await marker(t)).not.toContain('running')
})

const agentCall = (s: ReturnType<typeof makeStub>, prompt: string, description = 'apply d') =>
  s.fire('tool_call', { toolCallId: '1', toolName: 'Agent', input: { prompt, description, subagent_type: 'general-purpose' } })

test('Agent tool_call naming the skill and a change marks it by subagent; finish by description', async () => {
  const s = await drive(load(undefined, five))
  await agentCall(s, 'Use openspec-apply-change on d.')
  await s.flush()
  expect(widget(s)).toBe('Apply 3 · Review 1')
  expect(await marker(s)).toContain('running: Apply by subagent')
  s.projects.d.completed = 2
  s.emit('subagents:completed', { id: 'x', type: 'general-purpose', description: 'apply d', status: 'completed' })
  await s.flush()
  expect(widget(s)).toBe('Apply 3 · Review 1')
  expect(await marker(s)).not.toContain('running')
})

test('subagent fails with unchanged state: no progress yet and the card returns to Ready to apply', async () => {
  const s = await drive(load(undefined, five))
  await agentCall(s, 'openspec-apply-change d')
  await s.flush()
  s.emit('subagents:failed', { id: 'x', description: 'apply d', status: 'error' })
  await s.flush()
  expect(widget(s)).toBe('Ready to apply 1 · Apply 2 · Review 1')
  expect(await marker(s)).toContain('no progress yet (Apply, subagent)')
})

test('subagent events: nested and workflow payloads and other descriptions are ignored', async () => {
  const s = await drive(load(undefined, five))
  await agentCall(s, 'openspec-apply-change d')
  await s.flush()
  for (const d of [{ description: 'apply d', parentAgentId: 'p' }, { description: 'apply d', workflowId: 'w' }, { description: 'other' }, null, 'x', { description: 5 }])
    s.emit('subagents:completed', d)
  await s.flush()
  expect(await marker(s)).toContain('running: Apply by subagent')
})

test('two spawns: the finish event matches the right marker', async () => {
  const s = await drive(load(undefined, five))
  s.projects.e = { completed: 0, total: 2 }
  await s.fire('turn_end')
  await s.flush()
  await agentCall(s, 'openspec-apply-change d', 'apply d')
  await agentCall(s, 'openspec-apply-change e', 'apply e')
  await s.flush()
  s.emit('subagents:failed', { description: 'apply e' })
  await s.flush()
  const t = await marker(s)
  expect(t).toContain('running: Apply by subagent')
  expect(t).toContain('no progress yet (Apply, subagent)')
})

test('no finish event: after agent_end with unchanged state the card shows no progress yet', async () => {
  const s = await drive(load(undefined, five))
  await agentCall(s, 'openspec-apply-change d')
  await s.flush()
  await s.fire('agent_end')
  await s.flush()
  expect(await marker(s)).toContain('no progress yet (Apply, subagent)')
})

test('state change clears the marker', async () => {
  const s = await drive(load(undefined, five))
  await s.fire('input', { text: '/skill:openspec-apply-change d', source: 'interactive' })
  await s.flush()
  s.projects.d.completed = 1
  await s.fire('turn_end')
  await s.flush()
  expect(widget(s)).toBe('Apply 3 · Review 1')
  expect(await marker(s)).not.toContain('running')
})

test('nicobailon subagent tool, a non-apply Agent prompt, an unknown name mark nothing; markers clear at session_start', async () => {
  const s = await drive(load(undefined, five))
  await s.fire('tool_call', { toolName: 'subagent', input: { tasks: [{ task: 'openspec-apply-change d' }] } })
  await agentCall(s, 'just edit files in d')
  await agentCall(s, 'openspec-apply-change on nothing known')
  await s.fire('tool_call', { toolName: 'Agent', input: {} })
  await s.flush()
  expect(await marker(s)).not.toContain('running: ')
  await s.fire('input', { text: '/skill:openspec-apply-change d', source: 'interactive' })
  await s.flush()
  expect(widget(s)).toBe('Apply 3 · Review 1')
  await start(s)
  expect(widget(s)).toBe('Ready to apply 1 · Apply 2 · Review 1')
})

test('session_start twice without shutdown does not stack timers or listeners', async () => {
  const s = await drive(load(undefined, five))
  await start(s)
  expect(s.timers.filter((t) => !t.cleared).length).toBe(1)
  await s.fire('session_shutdown')
  expect(s.unsubs).toBe(10) // five listeners, stopped by the second start and by shutdown
})

test('documents overlay lines are framed and padded to the same width (an overlay is drawn over the screen)', async () => {
  const s = load(undefined, five)
  await start(s)
  await docs(s, 'a')
  const lines = s.comp.render(60) as string[]
  expect(new Set(lines.map((l) => l.length))).toEqual(new Set([60]))
  expect(lines[0]).toMatch(/^┌─+┐$/)
})

// ---- Claude-like board panel (design decision 12) ----
const text = (s: ReturnType<typeof makeStub>) => panel(s).map(strip)
const one = (x: ReturnType<typeof makeStub>) => (x.projects.a = { completed: 1, total: 3 })

test('auto-open: the panel is shown at session_start without /board, the summary is hidden, timers run', async () => {
  const s = load(undefined, five)
  await open(s)
  expect(s.widgets.filter((w) => w.key === PANEL).at(-1)?.placement).toBe('aboveEditor')
  expect(panel(s)).toBeDefined()
  expect(s.live['openspec-board']).toBeUndefined()
  expect(s.customs).toEqual([]) // no overlay: the editor keeps the keyboard
  expect(s.timers.filter((t) => t.ms === 3000 && !t.cleared && t.unrefd).length).toBe(1)
})

test('auto-open: not without a root, not without a UI, and not again after /board hid it', async () => {
  let s = load(undefined, (x) => (x.noRoot = true))
  await open(s)
  expect(panel(s)).toBeUndefined()
  expect(widget(s)).toContain('no root')
  await board(s) // the hint panel is still available on request
  expect(panel(s).join('\n')).toContain('Ask the agent to run `openspec init`.')
  s = load(undefined, five)
  await open(s)
  await board(s) // hide
  expect(panel(s)).toBeUndefined()
  expect(widget(s)).toBe('Ready to apply 1 · Apply 2 · Review 1')
  await s.tick(30000)
  await s.fire('turn_end')
  await s.flush()
  expect(panel(s)).toBeUndefined() // refreshes never reopen a panel the user hid
  expect(s.timers.filter((t) => t.ms === 3000).every((t) => t.cleared)).toBe(true)
  await board(s)
  expect(panel(s)).toBeDefined() // toggle shows it again
  await s.fire('session_start', { reason: 'reload' }) // a reload opens it again
  await s.flush()
  expect(panel(s)).toBeDefined()
  expect(s.timers.filter((t) => t.ms === 3000 && !t.cleared).length).toBe(1)
})

test('all columns are shown, empty ones with (0), also with a single change (side by side at 150)', async () => {
  const s = load(undefined, one)
  s.width = 150
  await open(s)
  const t = text(s)
  expect(t.filter((l) => l.startsWith('┌'))).toHaveLength(2) // one row of four boxes, then Archived
  expect(t[0]).toMatch(/^┌ Propose \(0\) ─+┐┌ Ready to apply \(0\) ─+┐┌ Apply \(1\) ─+┐┌ Review \(0\) ─+┐$/)
  expect(t.join('\n')).toContain('Archived (0)')
  expect(t.join('\n')).toMatch(/│ a\s+│/)
  expect(t.join('\n')).toMatch(/│ #+\.+ 1\/3\s+│/)
  expect(t.length).toBeLessThanOrEqual(18)
})

test('layout: side by side from width 100, stacked below; every line is exactly the width', async () => {
  const s = load(undefined, five)
  await open(s)
  for (const [w, rows] of [[100, 'side'], [99, 'stacked'], [150, 'side'], [60, 'stacked'], [30, 'stacked']] as const) {
    s.width = w
    s.renders[PANEL]()
    const t = text(s)
    expect(new Set(t.map((l) => [...l].length))).toEqual(new Set([w]))
    const tops = t.filter((l) => l.startsWith('┌')).length
    expect(tops).toBe(rows === 'side' ? 2 : 5)
    expect(t.length).toBeLessThanOrEqual(18)
  }
})

test('boxes are equal width, titles are bold and colored in the phase color, borders colored too', async () => {
  const s = load(undefined, five)
  s.width = 150
  await open(s)
  const raw = panel(s)
  expect(raw[0]).toContain('\x1b[30m┌ \x1b[39m') // Propose: first theme color (blue family)
  expect(raw[0]).toContain('\x1b[1mApply (2)\x1b[22m')
  expect(raw[0]).toMatch(/\x1b\[32m\x1b\[1mApply \(2\)/) // Apply: warning
  const widths = text(s)[0].split(/(?<=┐)/).map((x) => [...x].length)
  expect(widths).toEqual([38, 38, 37, 37]) // 150 / 4, the remainder spread
  expect(raw.join('\n')).toMatch(/\x1b\[1m\x1b\[33mneeds review/) // bold accent (magenta family)
})

test('truncation: long names and status lines are cut with an ellipsis, never past the box', async () => {
  const s = load(undefined, (x) => {
    x.projects['a-very-long-change-name-that-does-not-fit-in-a-quarter'] = { completed: 3, total: 3 }
  })
  s.width = 100
  await open(s)
  const t = text(s)
  expect(t.some((l) => l.includes('…'))).toBe(true)
  expect(new Set(t.map((l) => [...l].length))).toEqual(new Set([100]))
})

test('per-column budget: no column starves the others, extra cards become +N more (wide and stacked)', async () => {
  const s = load(undefined, (x) => {
    for (let i = 0; i < 12; i++) x.projects[`z${String(i).padStart(2, '0')}`] = { completed: 0, total: 3 } // Ready to apply
    x.projects.ap = { completed: 1, total: 3 }
    x.projects.rv = { completed: 3, total: 3 }
    x.archived.push(...Array.from({ length: 5 }, (_, i) => `2026-01-0${i + 1}-old${i}`))
  })
  await open(s)
  for (const w of [150, 80]) {
    s.width = w
    s.renders[PANEL]()
    const t = text(s).join('\n')
    expect(text(s).length).toBeLessThanOrEqual(18)
    expect(t).toContain('Ready to apply (12)')
    expect(t).toMatch(/\+\d+ more/)
    expect(t).toMatch(/│ ap\b/) // Apply and Review keep their cards
    expect(t).toMatch(/│ rv\b/)
    expect(t).toContain('Archived (5)')
  }
})

test('stacked and tight: Archived gives way first, Apply and Review are never dropped', async () => {
  const s = load(undefined, (x) => {
    five(x)
    for (const n of 'efghij') x.projects[n] = { completed: 0, total: 3 }
    x.archived.push(...Array.from({ length: 12 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}-old`))
  })
  s.width = 70
  await open(s)
  await board(s, 'all')
  s.renders[PANEL]()
  const t = text(s).join('\n')
  expect(text(s).length).toBeLessThanOrEqual(30)
  expect(t).toContain('│ a ')
  expect(t).toContain('│ b ')
  expect(t).toContain('│ c ')
  expect(t).toContain('Archived (12)')
})

test('archived names flow in the box, recent 5 by default, all with /board all, +N more when over budget', async () => {
  const s = load(undefined, (x) => {
    five(x)
    x.archived.push(...Array.from({ length: 7 }, (_, i) => `2026-01-0${i + 1}-old${i + 1}`))
  })
  s.width = 120
  await open(s)
  expect(text(s).join('\n')).toContain('Archived (5)')
  await board(s, 'all')
  expect(text(s).join('\n')).toContain('Archived (7)')
  expect(text(s).join('\n')).toContain('2026-01-07-old7')
  await board(s, 'all')
  expect(text(s).join('\n')).toContain('Archived (5)')
})

test('a running apply is drawn yellow and a refusal red; needs review is bold', async () => {
  const s = load(undefined, five)
  await open(s)
  await s.fire('input', { text: '/skill:openspec-apply-change d', source: 'interactive' })
  await s.flush()
  expect(panel(s).join('\n')).toMatch(/\x1b\[32mrunning: Apply by main agent/)
  await s.fire('agent_end')
  await s.flush()
  expect(panel(s).join('\n')).toMatch(/\x1b\[35mno progress yet/)
})

test('rpc: plain stacked string[] panel opens by itself, capped at 10 lines, no color', async () => {
  const s = load({ mode: 'rpc' }, five)
  await open(s)
  expect(s.live[PANEL]).toContain('Apply (2)')
  expect(s.live[PANEL].length).toBeLessThanOrEqual(10)
  expect(s.live[PANEL].join('')).not.toMatch(/\x1b|┌/)
})

test('/board open: picker lists every card, choosing one opens its documents, cancel opens nothing', async () => {
  const s = load(undefined, (x) => {
    five(x)
    x.archived.push('2026-01-01-old')
  })
  await open(s)
  s.pick = () => undefined
  await board(s, 'open')
  expect(s.selects[0].title).toBe('Open change documents')
  expect(s.selects[0].options).toEqual(['d  (Ready to apply 0/3)', 'a  (Apply 1/3)', 'b  (Apply 2/3)', 'c  (Review 3/3)', '2026-01-01-old  (Archived)'])
  expect(s.customs).toEqual([])
  s.pick = (o) => o[1]
  void s.commands.board.handler('open', s.ctx)
  await s.flush()
  expect(s.customs).toHaveLength(1)
  expect((s.comp.render(80) as string[])[1]).toContain('a')
  await keys(s, K.esc)
  expect(s.done).toBeDefined()
})

test('/board open: no changes and non-tui notices, nothing thrown', async () => {
  let s = load()
  await open(s)
  await board(s, 'open')
  expect(s.notifies).toEqual(['No changes to open'])
  s = load({ mode: 'rpc' }, five)
  await open(s)
  await board(s, 'open')
  expect(s.selects).toEqual([])
  expect(s.notifies).toEqual(['Documents open only in the terminal UI'])
})

test('refresh triggers: agent_end, turn_end, write/edit/bash tool ends, session_start and subagents:* events update the open panel', async () => {
  const s = load(undefined, five)
  await open(s)
  const reviews = () => /Review \((\d)\)/.exec(text(s).join('\n'))![1]
  expect(reviews()).toBe('1')
  // each trigger: tick the task of `a` or untick it externally, then fire only that trigger
  const check = async (done: number, expected: string, fire: () => Promise<unknown> | void) => {
    s.projects.a.completed = done
    await fire()
    await s.flush()
    expect(reviews()).toBe(expected)
  }
  await check(3, '2', () => s.fire('agent_end'))
  await check(1, '1', () => s.fire('turn_end'))
  await check(3, '2', () => s.fire('tool_execution_end', { toolName: 'bash' }))
  await check(1, '2', () => s.fire('tool_execution_end', { toolName: 'read' })) // read-only tools do not refresh
  await check(1, '1', () => s.emit('subagents:completed', { description: 'x' }))
  await check(3, '2', () => s.emit('subagents:started', {}))
  await check(1, '1', () => s.emit('subagents:failed', {}))
  await check(3, '2', () => s.fire('session_start', { reason: 'reload' }))
  await check(1, '1', () => s.tick(3000)) // the poll
  expect(s.timers.filter((t) => t.ms === 3000 && !t.cleared).length).toBe(1)
})

test('the poll survives a failing CLI call and recovers on its own', async () => {
  const s = load(undefined, five)
  await open(s)
  s.missing = true
  await s.tick(3000)
  expect(text(s).join('\n')).toContain('OpenSpec not available')
  s.missing = false
  await s.tick(3000)
  expect(text(s).join('\n')).toContain('Review (1)')
})
