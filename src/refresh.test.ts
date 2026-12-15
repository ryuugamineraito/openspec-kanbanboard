import { expect, mock, test } from 'claude-code/testing'
import { columnTexts, PANE, setup } from './testkit.ts'

const START = { surface: 'terminal', isInteractive: true, cwd: '/work' } as const
const DONE = { turnId: 't', reason: 'answer', answer: '', durationMs: 0, isAborted: false } as const

test('a completed task moves the card within the refresh interval', async ($, on) => {
  const t = setup(on)
  const clock = mock.clock(on)
  on('session.start', () => ({ cwd: '/work' }))
  t.projects.beta = { completed: 2, total: 3 }
  await $.session.start(START)
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  expect(columnTexts(await ui.drawn(), 'Apply')).toContain('beta')
  t.projects.beta.completed = 3
  await clock.advance(3000)
  expect(columnTexts(await ui.drawn(), 'Review')).toContain('beta')
  expect(columnTexts(await ui.drawn(), 'Apply')).not.toContain('beta')
})

test('a main-session turn.complete refreshes at once', async ($, on) => {
  const t = setup(on)
  on('turn.complete', () => ({ text: '' }))
  t.projects.beta = { completed: 2, total: 3 }
  await $.command.run({ command: 'board', args: '' })
  const ui = await $.ui.mount(PANE)
  t.projects.beta.completed = 3
  await $.turn.complete(DONE)
  expect(columnTexts(await ui.drawn(), 'Review')).toContain('beta')
})

test('no CLI call runs while the pane is not open', async ($, on) => {
  const t = setup(on)
  const clock = mock.clock(on)
  on('session.start', () => ({ cwd: '/work' }))
  on('turn.complete', () => ({ text: '' }))
  t.projects.beta = { completed: 2, total: 3 }
  await $.session.start(START)
  await clock.advance(30000)
  await $.turn.complete(DONE)
  expect(t.calls).toEqual([])
})
