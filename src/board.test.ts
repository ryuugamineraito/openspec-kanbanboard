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
  expect(columnTexts(tree, 'Propose')).toEqual(['Propose (1)', 'alpha', 'artifacts 2/4', 'Complete proposal'])
  expect(columnTexts(tree, 'Apply')).toEqual(['Apply (1)', 'beta', 'tasks 2/5', 'Continue apply'])
  expect(columnTexts(tree, 'Review')).toEqual(['Review (0)'])
  expect(await ui.find({ type: 'Text', text: 'No changes.' })).toBeUndefined()
})

test('unsupported schema is marked with its name and has no action', async ($, on) => {
  const t = setup(on)
  t.projects.odd = { schemaName: 'other', completed: 0, total: 0 }
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: 'odd (unsupported schema: other)' })).toBeDefined()
  expect(await ui.find({ key: 'act-odd' })).toBeUndefined()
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

const INIT = ['openspec', 'init', '--tools', 'claude', '--scope', 'project', '--no-animation']
const inits = (t: any) => t.calls.filter((c: string[]) => c[1] === 'init')

test('no root offers init; cancel runs nothing; confirm runs the exact argv once and shows the empty board', async ($, on) => {
  const t = setup(on)
  t.setNoRoot(true)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Text', text: /No OpenSpec root found/ })).toBeDefined()
  await ui.press({ key: 'init' })
  expect(await ui.find({ type: 'Text', text: 'Folder: /work' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Command: ' + INIT.join(' ') })).toBeDefined()
  expect(inits(t).length).toBe(0)
  await ui.press({ key: 'init-cancel' })
  expect(inits(t).length).toBe(0)
  expect(await ui.find({ key: 'init' })).toBeDefined()
  await ui.press({ key: 'init' })
  await ui.press({ key: 'init-confirm' })
  expect(inits(t)).toEqual([INIT])
  expect(await ui.find({ type: 'Text', text: 'No changes.' })).toBeDefined()
  expect(await ui.find({ key: 'init' })).toBeUndefined()
})

test('init failure shows the output and keeps the button', async ($, on) => {
  const t = setup(on)
  t.setNoRoot(true)
  t.setInit({ exitCode: 1, stdout: '', stderr: 'permission denied' })
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'init' })
  await ui.press({ key: 'init-confirm' })
  expect(await ui.find({ type: 'Text', text: /permission denied/ })).toBeDefined()
  expect(await ui.find({ key: 'init' })).toBeDefined()
})

test('no init button when the binary is missing', async ($, on) => {
  const t = setup(on)
  t.setMissing(true)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'init' })).toBeUndefined()
})
