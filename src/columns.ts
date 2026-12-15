export type Column = 'Propose' | 'Ready to apply' | 'Apply' | 'Review' | 'Done' | 'Archived' | 'unsupported'

export type ColumnInput = {
  artifacts: { id: string; status: string }[]
  completedTasks: number
  totalTasks: number
  schemaName: string
  archived: boolean
  // task counts recorded when the user approved, or none
  approval?: { completedTasks: number; totalTasks: number } | null
  // a running apply or request-changes dispatch: display-only, draws Ready to apply or Review in Apply
  applyRunning?: boolean
}

const ARTIFACTS = ['proposal', 'specs', 'design', 'tasks']

export const artifactsDone = (artifacts: ColumnInput['artifacts']) =>
  ARTIFACTS.filter((id) => artifacts.some((a) => a.id === id && a.status === 'done')).length

export function columnFor(c: ColumnInput): Column {
  if (c.archived) return 'Archived'
  if (c.schemaName !== 'spec-driven') return 'unsupported'
  if (artifactsDone(c.artifacts) < ARTIFACTS.length) return 'Propose'
  if (c.completedTasks === 0) return c.applyRunning ? 'Apply' : 'Ready to apply'
  if (c.completedTasks < c.totalTasks) return 'Apply'
  const a = c.approval
  return a && a.completedTasks === c.completedTasks && a.totalTasks === c.totalTasks ? 'Done' : c.applyRunning ? 'Apply' : 'Review'
}
