import { expect, mock, test } from 'claude-code/testing'
import { columnTexts, PANE, setup } from './testkit.ts'

test('/board opens a pane titled "OpenSpec board" and the command is registered', async ($, on) => {
  const t = setup(on)
  mock.clock(on)
  on('session.start', () => ({ cwd: '/work' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  expect(t.registered[0].name).toBe('board')
  await $.command.run({ command: 'board', args: '' })
  expect(t.opened.length).toBe(1)
  expect(t.opened[0].id).toBe('board')
  expect(t.opened[0].title).toBe('OpenSpec board')
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'No changes.' })).toBeDefined()
})

test('two changes show two cards in the right columns', async ($, on) => {
  const t = setup(on)
  t.projects.alpha = { done: 2, completed: 0, total: 0 }
  t.projects.beta = { completed: 2, total: 5 }
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  const tree = await ui.drawn()
  expect(columnTexts(tree, 'Propose')).toEqual(['Propose (1)', 'alpha', 'artifacts 2/4'])
  expect(columnTexts(tree, 'Apply')).toEqual(['Apply (1)', 'beta', '####...... 2/5'])
  expect(columnTexts(tree, 'Review')).toEqual(['Review (0)'])
  expect(await ui.find({ type: 'Text', text: 'No changes.' })).toBeUndefined()
})

test('unsupported schema is marked with its name', async ($, on) => {
  const t = setup(on)
  t.projects.odd = { schemaName: 'other', completed: 0, total: 0 }
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'odd (unsupported schema: other)' })).toBeDefined()
})

test('missing openspec shows an error instead of an empty board', async ($, on) => {
  const t = setup(on)
  t.setMissing(true)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /OpenSpec not available/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'No changes.' })).toBeUndefined()
})

test('archived column appears only after the toggle', async ($, on) => {
  const t = setup(on)
  t.projects.beta = { completed: 2, total: 5 }
  t.archived.push('old-one')
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'old-one' })).toBeUndefined()
  expect(columnTexts(await ui.drawn(), 'Archived')).toBe(null)
  await ui.press({ key: 'toggle-archived' })
  expect(columnTexts(await ui.drawn(), 'Archived')).toEqual(['Archived (1)', 'old-one'])
  await ui.press({ key: 'toggle-archived' })
  expect(await ui.find({ type: 'Text', text: 'old-one' })).toBeUndefined()
})

test('no root shows the CLI message and a hint to ask the agent, with no init action', async ($, on) => {
  const t = setup(on)
  t.setNoRoot(true)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /No OpenSpec root found/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Ask the agent to run `openspec init`.' })).toBeDefined()
  expect(await ui.find({ key: 'init' })).toBeUndefined()
  expect(t.calls.some((c: string[]) => c[1] === 'init')).toBe(false)
})

test('no hint when the binary is missing', async ($, on) => {
  const t = setup(on)
  t.setMissing(true)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /openspec init/ })).toBeUndefined()
})

test('cards show a progress bar with x/y, Review says needs review, headers name phases', async ($, on) => {
  const t = setup(on)
  t.projects.beta = { completed: 3, total: 8 }
  t.projects.gamma = { completed: 2, total: 2 }
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  const tree = await ui.drawn()
  expect(columnTexts(tree, 'Apply')).toContain('####...... 3/8')
  expect(columnTexts(tree, 'Review')).toEqual(['Review (1)', 'gamma', '########## 2/2', 'needs review'])
  for (const n of ['Propose', 'Ready to apply', 'Apply', 'Review', 'Done']) expect(columnTexts(tree, n)[0]).toMatch(new RegExp(`^${n} \\(\\d+\\)$`))
})
