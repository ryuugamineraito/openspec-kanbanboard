import { expect, test } from 'claude-code/testing'
import { bar, PHASE_COLOR } from './style.ts'

test('bar fills proportionally', () => {
  expect(bar(0, 8, 10)).toBe('..........')
  expect(bar(3, 8, 10)).toBe('####......')
  expect(bar(8, 8, 10)).toBe('##########')
})

test('bar edge cases', () => {
  expect(bar(0, 0, 10)).toBe('')
  expect(bar(12, 8, 10)).toBe('##########')
  expect(bar(-1, 8, 10)).toBe('..........')
  expect(bar(1, 100, 10)).toBe('#.........')
  expect(bar(99, 100, 10)).toBe('#########.')
  expect(bar(5, 8, 4).length).toBe(4)
})

test('every column has a color', () => {
  for (const c of ['Propose', 'Ready to apply', 'Apply', 'Review', 'Done', 'Archived', 'unsupported'] as const) {
    expect(typeof PHASE_COLOR[c]).toBe('string')
  }
})
