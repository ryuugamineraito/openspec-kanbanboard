import { columnFor, type Column, type ColumnInput } from '../src/columns.ts'
import { bar } from '../src/style.ts'

export const COLUMNS: Column[] = ['Propose', 'Ready to apply', 'Apply', 'Review', 'Archived']
export type Marker = {
  change: string
  phase: 'Propose' | 'Update' | 'Apply' | 'Sync' | 'Archive' // label only; the column never follows it
  executor: 'main' | 'subagent'
  stateBefore: string
  status: 'running' | 'noprogress'
  description?: string // the Agent call's description: how a subagents:* event finds its marker
  finished?: boolean // a matching subagents:completed/failed arrived
}
export type Card = {
  name: string
  column: Column // derived from files only; markers compare against this
  input: ColumnInput
  schemaName: string
  artifactsDone: number
  completedTasks: number
  totalTasks: number
}
export type View = { cards: Card[] | null; markers: Record<string, Marker>; error: string | null; noRoot: boolean }

export const sigOf = (c: Card) => JSON.stringify([c.column, c.completedTasks, c.totalTasks, c.artifactsDone])
// A running apply on a Ready to apply card is drawn in Apply; other markers never move a card.
export const shown = (c: Card, m?: Marker): Column =>
  columnFor({ ...c.input, applyRunning: m?.status === 'running' && m.phase === 'Apply' && c.column === 'Ready to apply' })

// One plain-text line, no color. Archived is history, so it is not counted.
export function widgetLine(v: View): string {
  if (v.noRoot) return 'OpenSpec: no root here (ask the agent to run `openspec init`)'
  if (v.error) return 'OpenSpec: unavailable (' + v.error.slice(0, 60) + ')'
  if (!v.cards) return 'OpenSpec: loading'
  if (!v.cards.length) return 'OpenSpec: no changes'
  const parts = COLUMNS.slice(0, 4).flatMap((col) => {
    const n = v.cards!.filter((c) => shown(c, v.markers[c.name]) === col).length
    return n ? [`${col} ${n}`] : []
  })
  return parts.length ? parts.join(' · ') : 'OpenSpec: no active changes'
}

export const cut = (s: string, w: number) => (s.length > w ? s.slice(0, Math.max(0, w - 1)) + '…' : s) // shortcut: plain text only, one cell per char

export function cardLines(c: Card, m?: Marker): string[] {
  const sc = shown(c, m)
  const detail =
    sc === 'Propose' ? `artifacts ${c.artifactsDone}/4`
    : sc === 'Ready to apply' && c.totalTasks === 0 ? 'ready to apply'
    : ['Apply', 'Review'].includes(sc) || (sc === 'Ready to apply' && c.totalTasks > 0) ? `${bar(c.completedTasks, c.totalTasks, 10)} ${c.completedTasks}/${c.totalTasks}`
    : ''
  const who = (e: string) => (e === 'main' ? 'main agent' : 'subagent')
  return [
    ...(detail ? [detail] : []),
    ...(sc === 'Review' ? ['needs review: ask the agent for changes or to archive'] : []),
    ...(m?.status === 'running' ? [`running: ${m.phase} by ${who(m.executor)}`] : []),
    ...(m?.status === 'noprogress' ? [`no progress yet (${m.phase}, ${who(m.executor)})`] : []),
  ]
}

// pi cuts a string[] widget at 10 lines (MAX_WIDGET_LINES, checked in 1.10.0); a component widget has no such cut.
export const PANEL_MAX = 10
export const PANEL_MAX_TUI = 16

// The live panel: a header with the count per non-empty column, one line per card. Over the cap the last cards
// (archived first, since columns run in board order) are dropped, never the headers.
export function panelLines(v: View, width: number, cap = PANEL_MAX): string[] {
  const lines: string[] = []
  if (v.error) lines.push(v.error)
  if (v.noRoot) lines.push('Ask the agent to run `openspec init`.')
  if (!v.cards) lines.push('Loading...')
  else if (!v.error && !v.cards.length) lines.push('No changes.')
  const groups = [...COLUMNS, 'unsupported' as Column]
    .map((col) => ({ col, items: (v.cards ?? []).filter((c) => shown(c, v.markers[c.name]) === col) }))
    .filter((g) => g.items.length)
  const total = groups.reduce((t, g) => t + g.items.length, 0)
  let fit = total // cards that fit, found by dropping from the end
  while (fit > 0 && lines.length + groups.length + fit + (fit < total ? 1 : 0) > cap) fit--
  let room = fit
  for (const g of groups) {
    lines.push(g.col === 'unsupported' ? 'Unsupported' : `${g.col} (${g.items.length})`)
    for (const c of g.items) {
      if (room-- <= 0) break
      lines.push(['  ' + c.name + (g.col === 'unsupported' ? ` (unsupported schema: ${c.schemaName})` : ''), ...cardLines(c, v.markers[c.name])].join('  '))
    }
  }
  if (fit < total) lines.push(`... ${total - fit} more (use /board <change> to read one)`)
  return lines.map((l) => cut(l, width))
}
