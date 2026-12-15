import { expect, test } from 'claude-code/testing'
import { dispatchText, phaseFor, type Phase } from './dispatch.ts'

const skills: Record<Phase, string[]> = {
  Propose: ['openspec-propose'],
  'Ready to apply': ['openspec-apply-change'],
  Apply: ['openspec-apply-change'],
  Review: ['openspec-update-change', 'openspec-apply-change'],
  Done: ['openspec-sync-specs', 'openspec-archive-change'],
}

for (const phase of Object.keys(skills) as Phase[]) {
  for (const executor of ['main', 'subagent'] as const) {
    test(`${phase} / ${executor}`, () => {
      const t = dispatchText({ change: 'x', phase, executor, feedback: 'fb' })
      expect(t).toContain('`x`')
      for (const s of skills[phase]) expect(t).toContain(s)
      if (executor === 'subagent') expect(t).toContain('A subagent must do this work')
      else expect(t).toContain('yourself in this session')
    })
  }
}

test('Review text carries feedback and asks for unchecked tasks, then apply', () => {
  const t = dispatchText({ change: 'x', phase: 'Review', executor: 'subagent', feedback: 'login button is misaligned' })
  expect(t).toContain('login button is misaligned')
  expect(t.indexOf('unchecked tasks')).toBeLessThan(t.indexOf('openspec-apply-change'))
})

for (const executor of ['main', 'subagent'] as const)
  test(`Review text orders tasks first, ticking, and tasks-file-only tracking (${executor})`, () => {
    const t = dispatchText({ change: 'x', phase: 'Review', executor, feedback: 'fb' })
    expect(t).toContain('before changing any code')
    expect(t).toContain('new unchecked tasks')
    expect(t).toContain('tick it as finished')
    expect(t).toContain('tracks progress only through the tasks file')
  })

test('Archived and unsupported have no action', () => {
  expect(phaseFor('Archived')).toBe(null)
  expect(phaseFor('unsupported')).toBe(null)
  expect(phaseFor('Review')).toBe('Review')
})
