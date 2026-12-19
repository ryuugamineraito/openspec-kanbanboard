export type Column = 'Propose' | 'Ready to apply' | 'Apply' | 'Review' | 'Archived' | 'unsupported'

export type ColumnInput = {
  artifacts: { id: string; status: string }[]
  completedTasks: number
  totalTasks: number
  schemaName: string
  archived: boolean
  // a running apply: display-only, draws Ready to apply in Apply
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
  return c.completedTasks < c.totalTasks ? 'Apply' : 'Review'
}
