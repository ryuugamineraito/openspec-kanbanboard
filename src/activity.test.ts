import { expect, mock, test } from 'claude-code/testing'
import { columnTexts, PANE, setup, texts } from './testkit.ts'

const DONE = { turnId: 't', reason: 'answer', answer: '', durationMs: 0, isAborted: false } as const
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 20)) }
const card = async (ui: any, col: string) => columnTexts(await ui.drawn(), col)

async function open($: any, on: any, completed: number, total: number) {
  on('turn.complete', () => ({ text: '' }))
  on('skill.prompt', (_$: any, e: any) => ({ text: e.text }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a' }))
  const t = setup(on)
  t.projects.beta = { completed, total }
  await $.command.run({ command: 'board', args: '' })
  return { t, ui: await $.ui.mount(PANE) }
}

const SKILL = (name: string) => ({ skill: 'openspec-apply-change', text: `skill body, example add-auth\nARGUMENTS: ${name}`, path: '/x/SKILL.md' })

test('no progress after a main turn; the marker clears when the derived state changes', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await $.skill.prompt(SKILL('beta'))
  await flush()
  await $.turn.complete({ ...DONE, agentId: 'sub1' })
  expect(await card(ui, 'Apply')).toContain('running: Apply by main agent')
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toContain('no progress yet (Apply, main)')
  t.projects.beta.completed = 3
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toEqual(['Apply (1)', 'beta', '######.... 3/5'])
  expect(t.store.get('markers')).toEqual({})
})

test('an aborted main turn without progress shows no progress yet', async ($, on) => {
  const { ui } = await open($, on, 2, 5)
  await $.skill.prompt(SKILL('beta'))
  await flush()
  await $.turn.complete({ ...DONE, reason: 'aborted', isAborted: true })
  expect(await card(ui, 'Apply')).toContain('no progress yet (Apply, main)')
})

test('a running apply on a Ready to apply card shows in Apply and returns after a turn with no progress', async ($, on) => {
  const { ui } = await open($, on, 0, 5)
  await $.skill.prompt(SKILL('beta'))
  await flush()
  for (let i = 0; i < 3; i++) {
    await ui.press({ key: 'reload' })
    await flush()
  }
  expect(await card(ui, 'Apply')).toEqual(expect.arrayContaining(['beta', '.......... 0/5', 'running: Apply by main agent']))
  expect(await card(ui, 'Ready to apply')).not.toContain('beta')
  await $.turn.complete(DONE)
  expect(await card(ui, 'Ready to apply')).toContain('no progress yet (Apply, main)')
  expect(await card(ui, 'Apply')).not.toContain('beta')
})

test('an apply marker never moves a Review card', async ($, on) => {
  const { ui } = await open($, on, 3, 3)
  await $.skill.prompt(SKILL('beta'))
  await flush()
  expect(await card(ui, 'Review')).toContain('running: Apply by main agent')
  expect(await card(ui, 'Apply')).not.toContain('beta')
})

test('an approval goes stale when a task is added', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  t.store.set('approvals', { beta: { change: 'beta', completedTasks: 3, totalTasks: 3, approvedAt: 'x' } })
  await $.turn.complete(DONE)
  expect(await card(ui, 'Done')).toContain('beta')
  t.projects.beta.total = 4
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toContain('beta')
  t.projects.beta.completed = 4
  await $.turn.complete(DONE)
  expect(await card(ui, 'Review')).toContain('beta') // old approval (3/3) ignored
})

test('the pane is read-only: no phase, approve or initialize action, only display and document-view buttons', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  t.projects.a = { done: 2, completed: 0, total: 0 }
  t.projects.b = { completed: 0, total: 5 }
  t.projects.c = { completed: 2, total: 5 }
  await ui.press({ key: 'reload' })
  const keys: string[] = []
  const walk = (n: any) => { if (n?.type === 'Button') keys.push(n.props.key); (n?.children ?? []).forEach(walk) }
  walk(await ui.drawn())
  expect(keys.sort()).toEqual(['open-a', 'open-b', 'open-beta', 'open-c', 'reload', 'toggle-archived'])
  await ui.press({ key: 'open-b' }) // the detail view adds only Back and tabs
  keys.length = 0
  walk(await ui.drawn())
  expect(keys.sort()).toEqual(['back', 'tab-0', 'tab-1', 'tab-2', 'tab-3'])
  expect(t.calls.every((c: string[]) => ['list', 'status'].includes(c[1]))).toBe(true)
  await ui.press({ key: 'back' })
  t.setNoRoot(true)
  await ui.press({ key: 'reload' })
  keys.length = 0
  walk(await ui.drawn())
  expect(keys.sort()).toEqual(['reload', 'toggle-archived'])
})

test('skill.prompt for a Ready to apply change marks it running in Apply by main agent', async ($, on) => {
  const { t, ui } = await open($, on, 0, 5)
  expect(await card(ui, 'Ready to apply')).toContain('beta')
  await $.skill.prompt(SKILL('beta'))
  await flush()
  expect(await card(ui, 'Apply')).toContain('running: Apply by main agent')
  const m = (t.store.get('markers') as any).beta
  await $.skill.prompt(SKILL('beta'))
  await flush()
  expect((t.store.get('markers') as any).beta).toEqual(m)
})

test('agent.spawn naming the skill and a change marks it by subagent; others mark nothing', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for unknown' })
  await $.agent.spawn({ prompt: 'Work on beta' })
  await $.skill.prompt(SKILL('unknown'))
  await $.skill.prompt({ skill: 'openspec-apply-change', text: 'no args', path: '/x' })
  await flush()
  expect(t.store.get('markers')).toBeUndefined()
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for beta' })
  await flush()
  expect(await card(ui, 'Apply')).toContain('running: Apply by subagent')
})

test('spawn naming two changes marks the one next to the apply skill', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  t.projects.other = { completed: 2, total: 5 }
  await ui.press({ key: 'reload' })
  await flush()
  await $.agent.spawn({ prompt: 'Implement `beta` using the openspec-apply-change skill. In parallel another agent does `other`.' })
  await flush()
  expect(Object.keys(t.store.get('markers') as any)).toEqual(['beta'])
})

test('pane never opened: a spawn still marks after loading the names on demand', async ($, on) => {
  on('turn.complete', () => ({ text: '' }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a' }))
  const t = setup(on)
  t.projects.beta = { completed: 2, total: 5 }
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for beta' })
  await flush()
  expect((t.store.get('markers') as any).beta).toMatchObject({ phase: 'Apply', executor: 'subagent', status: 'running' })
})

test('a change created after the last refresh is still marked', async ($, on) => {
  const { t } = await open($, on, 2, 5)
  t.projects.fresh = { completed: 1, total: 4 }
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for fresh' })
  await flush()
  expect(Object.keys(t.store.get('markers') as any)).toEqual(['fresh'])
})

test('a stale no-progress marker is replaced; a running one is kept', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await $.skill.prompt(SKILL('beta'))
  await flush()
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toContain('no progress yet (Apply, main)')
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for beta' })
  await flush()
  expect(await card(ui, 'Apply')).toContain('running: Apply by subagent')
  await $.skill.prompt(SKILL('beta'))
  await flush()
  expect((t.store.get('markers') as any).beta.executor).toBe('subagent')
})

// Other phases by conversation
const OTHER: [string, string, string][] = [
  ['openspec-propose', 'Propose', 'Review'],
  ['openspec-update-change', 'Update', 'Review'],
  ['openspec-sync-specs', 'Done', 'Review'],
  ['openspec-archive-change', 'Done', 'Review'],
]
for (const [skill, label, col] of OTHER) {
  test(`${skill} marks only the named card as running ${label} and never moves it`, async ($, on) => {
    const { t, ui } = await open($, on, 3, 3)
    t.projects.other = { completed: 1, total: 3 }
    await ui.press({ key: 'reload' })
    await flush()
    await $.skill.prompt({ skill, text: 'body\nARGUMENTS: beta', path: '/x' })
    await flush()
    expect(await card(ui, col)).toContain(`running: ${label} by main agent`)
    expect(await card(ui, 'Apply')).not.toContain(`running: ${label} by main agent`)
    expect(await card(ui, 'Apply')).toContain('other')
    expect((t.store.get('markers') as any).beta.phase).toBe(label)
    const m = (t.store.get('markers') as any).beta
    await $.skill.prompt({ skill, text: 'body\nARGUMENTS: beta', path: '/x' })
    await flush()
    expect((t.store.get('markers') as any).beta).toEqual(m)
    expect(Object.keys(t.store.get('markers') as any)).toEqual(['beta'])
  })
  test(`${skill}: unknown or missing name marks nothing`, async ($, on) => {
    const { t } = await open($, on, 3, 3)
    await $.skill.prompt({ skill, text: 'body\nARGUMENTS: nope', path: '/x' })
    await $.skill.prompt({ skill, text: 'no args', path: '/x' })
    await flush()
    expect(t.store.get('markers')).toBeUndefined()
  })
}

test('archive: the marker clears when the card disappears', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  await $.skill.prompt({ skill: 'openspec-archive-change', text: 'x\nARGUMENTS: beta', path: '/x' })
  await flush()
  delete t.projects.beta
  await ui.press({ key: 'reload' })
  await flush()
  expect(t.store.get('markers')).toEqual({})
})

// board_approve
const TOOL = 'mcp__openspec-board__board_approve'
async function openTool($: any, on: any, completed: number, total: number, closed = false, answer: 'allow' | 'deny' = 'allow') {
  on('turn.complete', () => ({ text: '' }))
  // Stands for the person answering Claude Code's permission prompt (the tool.check ask)
  on('classic.PermissionRequest', () => ({ decision: answer === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: 'no' } }))
  const t = setup(on)
  mock.clock(on)
  on('session.start', () => ({ cwd: '/work' }))
  t.projects.beta = { completed, total }
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  if (!closed) await $.command.run({ command: 'board', args: '' })
  return { t, ui: await $.ui.mount(PANE) }
}

test('tool.check asks and names the change', async ($, on) => {
  await openTool($, on, 3, 3)
  const v: any = await $.tool.check({ tool: TOOL, input: { change: 'beta' } })
  expect(v.decision).toBe('ask')
  expect(v.reason).toBe('Approve beta on the board?')
})

test('an allowed board_approve call records the approval and the card is in Done', async ($, on) => {
  const { t, ui } = await openTool($, on, 3, 3)
  const r: any = await $.tool.call({ tool: TOOL, change: 'beta' })
  expect(r.isError).toBeFalsy()
  expect(JSON.stringify(r)).toContain('approved beta')
    expect((t.store.get('approvals') as any).beta).toMatchObject({ change: 'beta', completedTasks: 3, totalTasks: 3 })
  expect(await card(ui, 'Done')).toContain('beta')
})

test('a denied call never reaches the handler and records nothing', async ($, on) => {
  const { t, ui } = await openTool($, on, 3, 3, false, 'deny')
  const r: any = await $.tool.call({ tool: TOOL, change: 'beta' })
  expect(r.isError).toBe(true)
  expect(t.store.get('approvals')).toBeUndefined()
  expect(await card(ui, 'Review')).toContain('beta')
})

test('board_approve returns an error for a non-Review or unknown change and records nothing', async ($, on) => {
  const { t, ui } = await openTool($, on, 2, 5)
  const a: any = await $.tool.call({ tool: TOOL, change: 'beta' })
  const b: any = await $.tool.call({ tool: TOOL, change: 'nope' })
  expect(a.isError && b.isError).toBe(true)
  expect(a.text).toContain('not in Review')
  expect(b.text).toContain('Unknown change')
    expect(t.store.get('approvals')).toBeUndefined()
})
