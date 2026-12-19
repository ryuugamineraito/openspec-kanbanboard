import { expect, test } from 'claude-code/testing'
import { createExtension } from './board.ts'
import { K, makeStub } from './stub.ts'

const load = (o?: Parameters<typeof makeStub>[0], setup?: (s: ReturnType<typeof makeStub>) => void) => {
  const s = makeStub(o)
  setup?.(s)
  createExtension({ setInterval: s.setInterval, clearInterval: s.clearInterval, readFile: s.readFile })(s.pi)
  return s
}
const widget = (s: ReturnType<typeof makeStub>) => s.widgets.filter((w) => w.lines).at(-1)?.lines?.[0]
const start = async (s: ReturnType<typeof makeStub>) => (await s.fire('session_start', { reason: 'startup' }), await s.flush())
const PANEL = 'openspec-board-panel'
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
  expect(s.timers.map((t) => [t.ms, t.unrefd])).toEqual([[30000, true]])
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

test('panel: toggles above the editor, hides the summary and restores it on close', async () => {
  const s = load(undefined, five)
  await start(s)
  expect(s.live['openspec-board']).toEqual(['Ready to apply 1 · Apply 2 · Review 1'])
  await board(s)
  expect(s.widgets.filter((w) => w.key === PANEL).at(-1)?.placement).toBe('aboveEditor')
  expect(s.live['openspec-board']).toBeUndefined()
  expect(panel(s).join('\n')).not.toMatch(/\x1b/)
  expect(s.customs).toEqual([]) // no overlay: the chat stays readable and the editor keeps the keyboard
  expect(s.timers.filter((t) => t.ms === 3000 && !t.cleared && t.unrefd).length).toBe(1)
  await board(s)
  expect(panel(s)).toBeUndefined()
  expect(s.live['openspec-board']).toEqual(['Ready to apply 1 · Apply 2 · Review 1'])
  expect(s.timers.filter((t) => t.ms === 3000).every((t) => t.cleared)).toBe(true)
})

test('panel: a header with a count per column, one line per card with bar and status', async () => {
  const s = load(undefined, five)
  await start(s)
  await board(s)
  expect(panel(s)).toEqual([
    'Ready to apply (1)',
    '  d  .......... 0/3',
    'Apply (2)',
    '  a  ###....... 1/3',
    '  b  #######... 2/3',
    'Review (1)',
    '  c  ########## 3/3  needs review: ask the agent for changes or to archive',
  ])
})

test('panel: lines are cut to the terminal width', async () => {
  const s = makeStub()
  five(s)
  createExtension({ setInterval: s.setInterval, clearInterval: s.clearInterval, readFile: s.readFile, columns: () => 30 })(s.pi)
  await start(s)
  await board(s)
  expect(panel(s).every((l) => l.length <= 28)).toBe(true)
  expect(panel(s).at(-1)).toMatch(/…$/)
})

test('panel: unsupported card with its schema; archived recent 5, then all with /board all', async () => {
  const s = load(undefined, (x) => {
    x.projects.u = { completed: 0, total: 0, schemaName: 'other' }
    x.archived.push(...Array.from({ length: 7 }, (_, i) => `2026-01-0${i + 1}-old${i + 1}`))
  })
  await start(s)
  await board(s)
  let text = panel(s).join('\n')
  expect(text).toContain('Archived (5)')
  expect(text).toMatch(/Unsupported\n  u \(unsupported schema: other\)/)
  expect(text).not.toContain('more (use')
  await board(s, 'all')
  expect(panel(s).join('\n')).toContain('Archived (7)')
  await board(s, 'all')
  expect(panel(s).join('\n')).toContain('Archived (5)')
  await board(s)
  expect(panel(s)).toBeUndefined()
  await board(s, 'all') // opens a closed panel, already with all archived
  expect(panel(s).join('\n')).toContain('Archived (7)')
})

test('panel cap (16 in the TUI): archived cards are dropped first, headers and counts stay, a more line says how many', async () => {
  const s = load(undefined, (x) => {
    five(x)
    for (const n of 'efg') x.projects[n] = { completed: 0, total: 3 }
    x.archived.push(...Array.from({ length: 12 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}-old`))
  })
  await start(s)
  await board(s, 'all')
  const p = panel(s)
  expect(p.length).toBe(16)
  expect(p.filter((l) => /^\S/.test(l))).toEqual(['Ready to apply (4)', 'Apply (2)', 'Review (1)', 'Archived (12)', '... 8 more (use /board <change> to read one)'])
  expect(p.filter((l) => l.includes('-old')).length).toBe(4) // the newest archived cards that still fit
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

test('panel: no root shows the CLI message and the hint; summary rules stay', async () => {
  const s = load(undefined, (x) => (x.noRoot = true))
  await start(s)
  expect(widget(s)).toContain('no root')
  await board(s)
  expect(panel(s)).toEqual(['No OpenSpec root found from the current directory. Run openspec init to create a root here.', 'Ask the agent to run `openspec init`.'])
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
  expect(await names('')).toEqual(['all', 'a', 'b', 'c', 'd', '2026-01-01-old'])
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
  const t = panel(s).join('\n')
  await board(s) // close again
  return t
}

test('input: /skill:openspec-apply-change on Ready to apply shows running Apply by main agent', async () => {
  const s = await drive(load(undefined, five))
  await s.fire('input', { text: '/skill:openspec-apply-change d', source: 'interactive' })
  await s.flush()
  expect(widget(s)).toBe('Apply 3 · Review 1')
  expect(await marker(s)).toMatch(/Apply \(3\)[^]*\n  d  [#.]+ 0\/3  running: Apply by main agent/)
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
  expect(s.unsubs).toBe(4) // two listeners, stopped by the second start and by shutdown
})

test('documents overlay lines are framed and padded to the same width (an overlay is drawn over the screen)', async () => {
  const s = load(undefined, five)
  await start(s)
  await docs(s, 'a')
  const lines = s.comp.render(60) as string[]
  expect(new Set(lines.map((l) => l.length))).toEqual(new Set([60]))
  expect(lines[0]).toMatch(/^┌─+┐$/)
})
