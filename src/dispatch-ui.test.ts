import { expect, mock, test } from 'claude-code/testing'
import { columnTexts, PANE, setup, texts } from './testkit.ts'

const DONE = { turnId: 't', reason: 'answer', answer: '', durationMs: 0, isAborted: false } as const
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
const card = async (ui: any, col: string) => columnTexts(await ui.drawn(), col)
const never = () => new Promise(() => {})

async function open($: any, on: any, completed: number, total: number, opts?: Parameters<typeof setup>[1]) {
  on('turn.complete', () => ({ text: '' }))
  on('skill.prompt', (_$: any, e: any) => ({ text: e.text }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a' }))
  const t = setup(on, opts)
  t.projects.beta = { completed, total }
  await $.command.run({ command: 'board', args: '' })
  return { t, ui: await $.ui.mount(PANE) }
}

test('cancelling the executor choice dispatches nothing and leaves the card', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await ui.press({ key: 'act-beta' })
  expect(await ui.find({ key: 'executor' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Continue apply: beta' })).toBeDefined()
  await ui.select({ key: 'executor', value: 'subagent' })
  await ui.press({ key: 'cancel' })
  expect(t.submitted).toEqual([])
  expect(await card(ui, 'Apply')).toEqual(['Apply (1)', 'beta', 'tasks 2/5', 'Continue apply'])
})

test('confirm submits the prompt without awaiting it and shows the marker', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5, { submit: never })
  await ui.press({ key: 'act-beta' })
  await ui.select({ key: 'executor', value: 'subagent' })
  await ui.press({ key: 'confirm' })
  expect(t.submitted.length).toBe(1)
  expect(t.submitted[0]).toContain('openspec-apply-change')
  expect(t.submitted[0]).toContain('`beta`')
  expect(t.submitted[0]).toContain('A subagent must do this work')
  expect(await card(ui, 'Apply')).toContain('running: Apply by subagent')
  expect((t.store.get('markers') as any).beta.status).toBe('running')
})

test('a second dispatch on a running card is refused', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5, { submit: never })
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await ui.press({ key: 'act-beta' })
  expect(await ui.find({ key: 'executor' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'Work is already running on beta.' })).toBeDefined()
  expect(t.submitted.length).toBe(1)
})

test('no progress after a main turn, then the user can dispatch again', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await flush()
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toContain('no progress yet (Apply, main)')
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  expect(t.submitted.length).toBe(2)
})

test('a subagent turn.complete or an unrelated earlier turn does not mark no progress', async ($, on) => {
  const { ui } = await open($, on, 2, 5, { submit: never })
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await $.turn.complete({ ...DONE, agentId: 'sub1' })
  expect(await card(ui, 'Apply')).toContain('running: Apply by main agent')
  await $.turn.complete(DONE) // submit has not resolved yet: the turn has not started
  expect(await card(ui, 'Apply')).toContain('running: Apply by main agent')
})

test('an aborted main turn without progress shows no progress yet', async ($, on) => {
  const { ui } = await open($, on, 2, 5)
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await flush()
  await $.turn.complete({ ...DONE, reason: 'aborted', isAborted: true })
  expect(await card(ui, 'Apply')).toContain('no progress yet (Apply, main)')
})

test('the marker clears when the derived state changes', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await flush()
  t.projects.beta.completed = 3
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toEqual(['Apply (1)', 'beta', 'tasks 3/5', 'Continue apply'])
  expect(t.store.get('markers')).toEqual({})
})

test('a refused dispatch shows the reason and can be retried', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5, { submit: () => ({ drop: 'the session was stopped and nobody has sent input since' }) })
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await flush()
  expect(await card(ui, 'Apply')).toContain('dispatch refused: the session was stopped and nobody has sent input since')
  expect(await card(ui, 'Apply')).toContain('Continue apply')
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  expect(t.submitted.length).toBe(2)
})

test('approve: cancel changes nothing, confirm moves to Done, store only', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  expect(await card(ui, 'Review')).toContain('Approve')
  await ui.press({ key: 'approve-beta' })
  expect(await ui.find({ type: 'Text', text: 'Approve beta? 3/3 tasks complete.' })).toBeDefined()
  await ui.press({ key: 'cancel' })
  expect(t.store.get('approvals')).toBeUndefined()
  expect(await card(ui, 'Review')).toContain('beta')
  await ui.press({ key: 'approve-beta' })
  await ui.press({ key: 'confirm' })
  expect(await card(ui, 'Done')).toContain('beta')
  expect((t.store.get('approvals') as any).beta).toMatchObject({ change: 'beta', completedTasks: 3, totalTasks: 3 })
  expect(t.calls.every((a) => a[0] === 'openspec' && ['list', 'status'].includes(a[1]))).toBe(true)
})

test('an added task makes the approval stale; a cleared store returns the card to Review', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  await ui.press({ key: 'approve-beta' })
  await ui.press({ key: 'confirm' })
  t.projects.beta.total = 4
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toContain('beta')
  t.projects.beta.completed = 4
  await $.turn.complete(DONE)
  expect(await card(ui, 'Review')).toContain('beta') // old approval (3/3) ignored
  t.store.set('approvals', { beta: { change: 'beta', completedTasks: 4, totalTasks: 4, approvedAt: 'x' } })
  await $.turn.complete(DONE)
  expect(await card(ui, 'Done')).toContain('beta')
  t.store.clear()
  await $.turn.complete(DONE)
  expect(await card(ui, 'Review')).toContain('beta')
})

test('request changes: empty feedback dispatches nothing, confirmed text has feedback, change and executor', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  expect(t.submitted).toEqual([])
  expect(await ui.find({ type: 'Text', text: 'Feedback is required to request changes.' })).toBeDefined()
  await ui.input({ key: 'feedback', text: 'login button is misaligned' })
  await ui.select({ key: 'executor', value: 'subagent' })
  await ui.press({ key: 'confirm' })
  expect(t.submitted.length).toBe(1)
  expect(t.submitted[0]).toContain('login button is misaligned')
  expect(t.submitted[0]).toContain('`beta`')
  expect(t.submitted[0]).toContain('new unchecked tasks')
  expect(t.submitted[0]).toContain('A subagent must do this work')
  expect(await card(ui, 'Apply')).toContain('running: Review by subagent')
  // sent back: new unchecked task derives the card into Apply and the marker clears
  t.projects.beta.total = 4
  await flush()
  await $.turn.complete(DONE)
  expect(await card(ui, 'Apply')).toEqual(['Apply (1)', 'beta', 'tasks 3/4', 'Continue apply'])
})

test('running apply on a Ready to apply card shows in Apply, stays across refreshes, returns on no progress', async ($, on) => {
  const { t, ui } = await open($, on, 0, 5)
  expect(await card(ui, 'Ready to apply')).toContain('beta')
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await flush()
  for (let i = 0; i < 3; i++) {
    await ui.press({ key: 'reload' })
    await flush()
  }
  expect(await card(ui, 'Apply')).toEqual(expect.arrayContaining(['beta', 'tasks 0/5', 'running: Ready to apply by main agent']))
  expect(await card(ui, 'Ready to apply')).not.toContain('beta')
  await $.turn.complete(DONE)
  expect(await card(ui, 'Ready to apply')).toContain('beta')
  expect(await card(ui, 'Apply')).not.toContain('beta')
  expect(await card(ui, 'Ready to apply')).toContain('no progress yet (Ready to apply, main)')
  expect(t.submitted.length).toBe(1)
})

test('a refused apply dispatch returns the card to Ready to apply', async ($, on) => {
  const { ui } = await open($, on, 0, 5, { submit: () => ({ drop: 'stopped' }) })
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  await flush()
  expect(await card(ui, 'Ready to apply')).toContain('dispatch refused: stopped')
  expect(await card(ui, 'Apply')).not.toContain('beta')
})

const SKILL = (name: string) => ({ skill: 'openspec-apply-change', text: `skill body, example add-auth\nARGUMENTS: ${name}`, path: '/x/SKILL.md' })

test('skill.prompt for a Ready to apply change marks it running in Apply by main agent', async ($, on) => {
  const { t, ui } = await open($, on, 0, 5)
  expect(await card(ui, 'Ready to apply')).toContain('beta')
  await $.skill.prompt(SKILL('beta'))
  expect(await card(ui, 'Apply')).toContain('running: Apply by main agent')
  expect((t.store.get('markers') as any).beta.begun).toBe(true)
  const m = (t.store.get('markers') as any).beta
  await $.skill.prompt(SKILL('beta'))
  expect((t.store.get('markers') as any).beta).toEqual(m)
})

test('agent.spawn naming the skill and a change marks it by subagent; others mark nothing', async ($, on) => {
  const { t, ui } = await open($, on, 2, 5)
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for unknown' })
  await $.agent.spawn({ prompt: 'Work on beta' })
  await $.skill.prompt(SKILL('unknown'))
  await $.skill.prompt({ skill: 'openspec-apply-change', text: 'no args', path: '/x' })
  expect(t.store.get('markers')).toBeUndefined()
  await $.agent.spawn({ prompt: 'Run openspec-apply-change for beta' })
  expect(await card(ui, 'Apply')).toContain('running: Apply by subagent')
})

test('a board-dispatched marker is kept when an apply event follows', async ($, on) => {
  const { ui } = await open($, on, 2, 5, { submit: never })
  await ui.press({ key: 'act-beta' })
  await ui.select({ key: 'executor', value: 'subagent' })
  await ui.press({ key: 'confirm' })
  await $.skill.prompt(SKILL('beta'))
  expect(await card(ui, 'Apply')).toContain('running: Apply by subagent')
})

// Group 9: a running Review request is shown in Apply
async function reviewRequest(ui: any) {
  await ui.press({ key: 'act-beta' })
  await ui.input({ key: 'feedback', text: 'fix it' })
  await ui.press({ key: 'confirm' })
}

test('running request changes shows in Apply, survives refreshes, reverts after the turn with no tasks added', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  await reviewRequest(ui)
  await flush()
  for (let i = 0; i < 3; i++) {
    await ui.press({ key: 'reload' })
    await flush()
  }
  expect(await card(ui, 'Apply')).toEqual(expect.arrayContaining(['beta', 'tasks 3/3', 'running: Review by main agent']))
  expect(await card(ui, 'Review')).not.toContain('beta')
  expect((t.store.get('markers') as any).beta.stateBefore).toContain('"Review"')
  await $.turn.complete(DONE)
  expect(await card(ui, 'Review')).toContain('no progress yet (Review, main)')
  expect(await card(ui, 'Apply')).not.toContain('beta')
})

test('a refused request changes returns the card to Review; other columns are unaffected', async ($, on) => {
  const { ui } = await open($, on, 3, 3, { submit: () => ({ drop: 'stopped' }) })
  await reviewRequest(ui)
  await flush()
  expect(await card(ui, 'Review')).toContain('dispatch refused: stopped')
  expect(await card(ui, 'Apply')).not.toContain('beta')
})

test('a running Apply dispatch on an Apply card stays in Apply (unchanged)', async ($, on) => {
  const { ui } = await open($, on, 2, 5, { submit: never })
  await ui.press({ key: 'act-beta' })
  await ui.press({ key: 'confirm' })
  expect(await card(ui, 'Apply')).toContain('running: Apply by main agent')
  expect(await card(ui, 'Review')).toEqual(['Review (0)'])
})

// Group 10: other phases by conversation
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
    expect(await card(ui, col)).toContain(`running: ${label} by main agent`)
    expect(await card(ui, 'Apply')).not.toContain(`running: ${label} by main agent`)
    expect(await card(ui, 'Apply')).toContain('other')
    expect((t.store.get('markers') as any).beta.phase).toBe(label)
    const m = (t.store.get('markers') as any).beta
    await $.skill.prompt({ skill, text: 'body\nARGUMENTS: beta', path: '/x' })
    expect((t.store.get('markers') as any).beta).toEqual(m)
    expect(Object.keys(t.store.get('markers') as any)).toEqual(['beta'])
  })
  test(`${skill}: unknown or missing name marks nothing`, async ($, on) => {
    const { t } = await open($, on, 3, 3)
    await $.skill.prompt({ skill, text: 'body\nARGUMENTS: nope', path: '/x' })
    await $.skill.prompt({ skill, text: 'no args', path: '/x' })
    expect(t.store.get('markers')).toBeUndefined()
  })
}

test('archive: the marker clears when the card disappears', async ($, on) => {
  const { t, ui } = await open($, on, 3, 3)
  await $.skill.prompt({ skill: 'openspec-archive-change', text: 'x\nARGUMENTS: beta', path: '/x' })
  delete t.projects.beta
  await ui.press({ key: 'reload' })
  await flush()
  expect(t.store.get('markers')).toEqual({})
})

// Group 11: board_approve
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
  expect(await ui.find({ key: 'confirm' })).toBeUndefined()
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
  expect(await ui.find({ key: 'confirm' })).toBeUndefined()
  expect(t.store.get('approvals')).toBeUndefined()
})

test('the Approve button still shows its confirm view and records only on Confirm', async ($, on) => {
  const { t, ui } = await openTool($, on, 3, 3)
  await ui.press({ key: 'approve-beta' })
  expect(await ui.find({ type: 'Text', text: 'Approve beta? 3/3 tasks complete.' })).toBeDefined()
  expect(t.store.get('approvals')).toBeUndefined()
  await ui.press({ key: 'confirm' })
  expect((t.store.get('approvals') as any).beta).toMatchObject({ completedTasks: 3 })
  expect(await card(ui, 'Done')).toContain('beta')
})
