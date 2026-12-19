import type { Column } from './columns.ts'

// Basic ANSI names so the terminal theme picks the shades.
export const PHASE_COLOR: Record<Column, string> = {
  Propose: 'blue',
  'Ready to apply': 'cyan',
  Apply: 'yellow',
  Review: 'magenta',
  Done: 'green',
  Archived: 'gray',
  unsupported: 'red',
}

// Partial progress is never drawn empty or full.
export function bar(done: number, total: number, width: number): string {
  if (total <= 0 || width <= 0) return ''
  const d = Math.min(Math.max(done, 0), total)
  let n = Math.round((d / total) * width)
  if (d > 0) n = Math.max(n, 1)
  if (d < total) n = Math.min(n, width - 1)
  return '#'.repeat(n) + '.'.repeat(width - n)
}
