import { expect, test } from 'claude-code/testing'
import { columnFor } from './columns.ts'

const ids = ['proposal', 'specs', 'design', 'tasks']
const done = ids.map((id) => ({ id, status: 'done' }))
const base = { artifacts: done, completedTasks: 0, totalTasks: 0, schemaName: 'spec-driven', archived: false }

test('Propose when any artifact is not done', () => {
  const artifacts = ids.map((id, i) => ({ id, status: i === 3 ? 'ready' : 'done' }))
  expect(columnFor({ ...base, artifacts, totalTasks: 3 })).toBe('Propose')
})
test('Ready to apply: artifacts done, no tasks complete, also with zero tasks', () => {
  expect(columnFor({ ...base, totalTasks: 5 })).toBe('Ready to apply')
  expect(columnFor(base)).toBe('Ready to apply')
})
test('Apply when some but not all tasks are complete', () => {
  expect(columnFor({ ...base, completedTasks: 2, totalTasks: 5 })).toBe('Apply')
})
test('Review when all complete and no approval', () => {
  expect(columnFor({ ...base, completedTasks: 5, totalTasks: 5 })).toBe('Review')
  expect(columnFor({ ...base, completedTasks: 5, totalTasks: 5, approval: null })).toBe('Review')
})
test('Done when approved with matching counts', () => {
  const approval = { completedTasks: 5, totalTasks: 5 }
  expect(columnFor({ ...base, completedTasks: 5, totalTasks: 5, approval })).toBe('Done')
})
test('approval with a changed total is stale', () => {
  const approval = { completedTasks: 5, totalTasks: 5 }
  expect(columnFor({ ...base, completedTasks: 5, totalTasks: 6, approval })).toBe('Apply')
  expect(columnFor({ ...base, completedTasks: 6, totalTasks: 6, approval })).toBe('Review')
})
test('Archived and unsupported schema', () => {
  expect(columnFor({ ...base, archived: true })).toBe('Archived')
  expect(columnFor({ ...base, schemaName: 'other', totalTasks: 2 })).toBe('unsupported')
})
test('applyRunning moves only Ready to apply and Review to Apply', () => {
  expect(columnFor({ ...base, totalTasks: 5, applyRunning: true })).toBe('Apply')
  expect(columnFor({ ...base, totalTasks: 5, applyRunning: false })).toBe('Ready to apply')
  const artifacts = ids.map((id, i) => ({ id, status: i === 3 ? 'ready' : 'done' }))
  expect(columnFor({ ...base, artifacts, totalTasks: 3, applyRunning: true })).toBe('Propose')
  expect(columnFor({ ...base, completedTasks: 2, totalTasks: 5, applyRunning: true })).toBe('Apply')
  expect(columnFor({ ...base, completedTasks: 5, totalTasks: 5, applyRunning: true })).toBe('Apply')
  const approval = { completedTasks: 5, totalTasks: 5 }
  expect(columnFor({ ...base, completedTasks: 5, totalTasks: 5, approval, applyRunning: true })).toBe('Done')
  expect(columnFor({ ...base, archived: true, applyRunning: true })).toBe('Archived')
  expect(columnFor({ ...base, schemaName: 'other', applyRunning: true })).toBe('unsupported')
})
