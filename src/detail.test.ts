import { expect, mock, test } from 'claude-code/testing'
import { PANE, setup } from './testkit.ts'

const START = { surface: 'terminal', isInteractive: true, cwd: '/work' } as const

async function open($: any, on: any) {
  const t = setup(on)
  t.projects.alpha = { completed: 1, total: 3 }
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  return { t, ui }
}
const find = (n: any, f: (n: any) => boolean, out: any[] = []): any[] => {
  if (n && typeof n === 'object') {
    if (f(n)) out.push(n)
    ;(n.children ?? []).forEach((c: any) => find(c, f, out))
  }
  return out
}
const md = async (ui: any) => find(await ui.drawn(), (n) => n.type === 'Markdown')[0]?.props.text
const labels = async (ui: any) => find(await ui.drawn(), (n) => n.type === 'Button' && n.props.key?.startsWith('tab-')).map((b) => b.props.label)

test('clicking a card opens its documents with Tasks first, as markdown', async ($, on) => {
  const { t, ui } = await open($, on)
  await ui.press({ key: 'open-alpha' })
  expect(await md(ui)).toBe('# alpha tasks.md')
  expect(await labels(ui)).toEqual(['[Tasks]', 'Proposal', 'Design', 'cap'])
  expect(await ui.find({ key: 'toggle-archived' })).toBeUndefined()
  expect(find(await ui.drawn(), (n) => n.props?.overflowY === 'scroll').length).toBe(1)
  expect(t.reads.every((p: string) => p.startsWith('/work/openspec/changes/alpha/'))).toBe(true)
})

test('switching tabs shows that document, Back returns to the board', async ($, on) => {
  const { ui } = await open($, on)
  await ui.press({ key: 'open-alpha' })
  await ui.press({ key: 'tab-3' })
  expect(await md(ui)).toBe('# alpha specs/cap/spec.md')
  expect(await labels(ui)).toEqual(['Tasks', 'Proposal', 'Design', '[cap]'])
  await ui.press({ key: 'back' })
  expect(await ui.find({ key: 'open-alpha' })).toBeDefined()
  expect(await md(ui)).toBeUndefined()
})

test('only files that exist get a tab', async ($, on) => {
  const { t, ui } = await open($, on)
  t.projects.alpha.docs = { 'proposal.md': '# only' }
  await ui.press({ key: 'open-alpha' })
  expect(await labels(ui)).toEqual(['[Proposal]'])
})

test('archived and unsupported cards show a not-shown message and no tabs', async ($, on) => {
  const { t, ui } = await open($, on)
  t.archived.push('old-one')
  t.projects.odd = { schemaName: 'other', completed: 0, total: 0 }
  await ui.press({ key: 'toggle-archived' })
  await ui.press({ key: 'open-old-one' })
  expect(await ui.find({ type: 'Text', text: 'Documents are not shown for archived changes.' })).toBeDefined()
  expect(await labels(ui)).toEqual([])
  await ui.press({ key: 'back' })
  await ui.press({ key: 'open-odd' })
  expect(await ui.find({ type: 'Text', text: /^Documents are not shown/ })).toBeDefined()
  expect(t.reads).toEqual([])
})

test('an unreadable file shows its error in the body', async ($, on) => {
  const { t, ui } = await open($, on)
  t.projects.alpha.docs = { 'proposal.md': '# p', 'tasks.md': '# t' }
  t.projects.alpha.broken = ['design.md']
  await ui.press({ key: 'open-alpha' })
  await ui.press({ key: 'tab-2' })
  expect(await ui.find({ type: 'Text', text: /Could not read .*design\.md/ })).toBeDefined()
  expect(await md(ui)).toBeUndefined()
})

test('refresh keeps the selected tab and shows ticked tasks without a redraw when nothing changed', async ($, on) => {
  const t = setup(on)
  const clock = mock.clock(on)
  on('session.start', () => ({ cwd: '/work' }))
  t.projects.alpha = { completed: 1, total: 3 }
  await $.session.start(START)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'open-alpha' })
  await ui.press({ key: 'tab-1' })
  await clock.advance(3000)
  expect(await md(ui)).toBe('# alpha proposal.md')
  await ui.press({ key: 'tab-0' })
  t.projects.alpha.docs!['tasks.md'] = '- [x] one'
  await clock.advance(3000)
  expect(await md(ui)).toBe('- [x] one')
  expect(await labels(ui)).toEqual(['[Tasks]', 'Proposal', 'Design', 'cap'])
})
