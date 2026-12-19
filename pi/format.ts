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

// Cards in column order (what up/down walks), then unsupported ones.
export function ordered(v: View): { col: Column; card: Card }[] {
  const list = v.cards ?? []
  return [...COLUMNS, 'unsupported' as Column].flatMap((col) => list.filter((c) => shown(c, v.markers[c.name]) === col).map((card) => ({ col, card })))
}

export function boardLines(v: View, sel: number, showAll: boolean, width: number): { lines: string[]; selLine: number } {
  const lines: string[] = []
  let selLine = 0
  if (v.error) lines.push(v.error)
  if (v.noRoot) lines.push('Ask the agent to run `openspec init`.')
  if (v.cards && !v.error && !v.cards.length) lines.push('No changes.')
  const items = ordered(v)
  let i = 0
  for (const col of [...COLUMNS, 'unsupported' as Column]) {
    const here = items.filter((x) => x.col === col)
    if (!here.length && col === 'unsupported') continue
    lines.push(col === 'unsupported' ? 'Unsupported' : `${col} (${here.length})`)
    for (const { card } of here) {
      if (i === sel) selLine = lines.length
      lines.push(`${i === sel ? '>' : ' '} ${card.name}${col === 'unsupported' ? ` (unsupported schema: ${card.schemaName})` : ''}`)
      for (const l of cardLines(card, v.markers[card.name])) lines.push('    ' + l)
      i++
    }
  }
  lines.push('', `up/down move · enter open · a ${showAll ? 'recent archived' : 'all archived'} · esc close`)
  return { lines: lines.map((l) => cut(l, width)), selLine }
}
