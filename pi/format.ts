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

type Part = { t: string; kind: 'detail' | 'review' | 'run' | 'stuck' }
function cardParts(c: Card, m?: Marker): Part[] {
  const sc = shown(c, m)
  const detail =
    sc === 'Propose' ? `artifacts ${c.artifactsDone}/4`
    : sc === 'Ready to apply' && c.totalTasks === 0 ? 'ready to apply'
    : ['Apply', 'Review'].includes(sc) || (sc === 'Ready to apply' && c.totalTasks > 0) ? `${bar(c.completedTasks, c.totalTasks, 10)} ${c.completedTasks}/${c.totalTasks}`
    : ''
  const who = (e: string) => (e === 'main' ? 'main agent' : 'subagent')
  return [
    ...(detail ? [{ t: detail, kind: 'detail' as const }] : []),
    ...(sc === 'Review' ? [{ t: 'needs review: ask the agent for changes or to archive', kind: 'review' as const }] : []),
    ...(m?.status === 'running' ? [{ t: `running: ${m.phase} by ${who(m.executor)}`, kind: 'run' as const }] : []),
    ...(m?.status === 'noprogress' ? [{ t: `no progress yet (${m.phase}, ${who(m.executor)})`, kind: 'stuck' as const }] : []),
  ]
}
export const cardLines = (c: Card, m?: Marker): string[] => cardParts(c, m).map((p) => p.t)

// pi cuts a string[] widget at 10 lines (MAX_WIDGET_LINES, checked in 1.10.0); a component widget has no such cut.
export const PANEL_MAX = 10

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

// ---- The Claude-like board: bordered column boxes with colored titles (TUI only) ----
// Colors are pi theme names (pi has no blue/cyan/magenta): the Claude board's phase colors map to the nearest ones.
export const PHASE_THEME: Record<Column, string> = { Propose: 'mdLink', 'Ready to apply': 'success', Apply: 'warning', Review: 'accent', Archived: 'muted', unsupported: 'error' }
export type Paint = { fg(color: string, s: string): string; bold(s: string): string }
export type Meas = { vw(s: string): number; trunc(s: string, w: number): string } // pi-tui's visibleWidth / truncateToWidth, injected
export const PLAIN: Paint = { fg: (_c, s) => s, bold: (s) => s }
export const ASCII: Meas = { vw: (s) => s.length, trunc: cut }
export const WIDE = 100 // terminal width from which the four columns sit side by side
export const BOARD_MAX = 18
export const BOARD_MAX_ALL = 30 // /board all lifts the cap so the full archive can be read

type Seg = [text: string, style?: (s: string) => string]
// Styled text of exactly w cells: segments are cut (plain text, before styling) and padded.
function fit(segs: Seg[], w: number, m: Meas): string {
  let out = ''
  let used = 0
  for (const [t, st] of segs) {
    if (used >= w) break
    const s = m.vw(t) > w - used ? m.trunc(t, w - used) : t
    out += st ? st(s) : s
    used += m.vw(s)
    if (s !== t) break
  }
  return out + ' '.repeat(Math.max(0, w - used))
}

export function boardLines(v: View, width: number, p: Paint, m: Meas, cap = BOARD_MAX): string[] {
  if (v.error || v.noRoot || !v.cards) return panelLines(v, width, cap).map((l) => m.trunc(l, width))
  const dim = (s: string) => p.fg('dim', s)
  const colorOf = (col: Column) => (s: string) => p.fg(PHASE_THEME[col], s)
  const by = (col: Column) => v.cards!.filter((c) => shown(c, v.markers[c.name]) === col)

  const box = (col: Column, rows: string[], w: number): string[] => {
    const f = colorOf(col)
    const title = m.trunc(`${col === 'unsupported' ? 'Unsupported' : col} (${by(col).length})`, Math.max(1, w - 5))
    return [
      f('┌ ') + f(p.bold(title)) + f(' ' + '─'.repeat(Math.max(0, w - 4 - m.vw(title))) + '┐'),
      ...rows.map((r) => f('│') + ' ' + r + ' ' + f('│')),
      f('└' + '─'.repeat(w - 2) + '┘'),
    ]
  }
  const style = (kind: Part['kind'], col: Column) => (s: string) =>
    kind === 'review' ? p.bold(p.fg('accent', s)) : kind === 'run' ? p.fg('warning', s) : kind === 'stuck' ? p.fg('error', s) : colorOf(col)(s)
  const label = (c: Card, col: Column): Seg[] => [[c.name, p.bold], ...(col === 'unsupported' ? ([[` (unsupported schema: ${c.schemaName})`, dim]] as Seg[]) : [])]
  const cardRows = (c: Card, col: Column, iw: number, oneRow: boolean): string[] => {
    const parts = cardParts(c, v.markers[c.name])
    if (oneRow) return [fit([...label(c, col), ...parts.flatMap((x) => [['  '], [x.t, style(x.kind, col)]] as Seg[])], iw, m)]
    return [fit(label(c, col), iw, m), ...parts.map((x) => fit([[x.t, style(x.kind, col)]], iw, m))]
  }
  // At most `rows` rows for the cards of one column; what does not fit becomes a `+N more` row.
  const fill = (col: Column, cards: Card[], rows: number, iw: number, oneRow: boolean): string[] => {
    const out: string[] = []
    let shownN = 0
    for (const c of cards) {
      const left = cards.length - shownN - 1
      const cr = cardRows(c, col, iw, oneRow)
      if (out.length + cr.length + (left > 0 ? 1 : 0) > rows) {
        if (shownN === 0) out.push(...cr.slice(0, Math.max(1, rows - (left > 0 ? 1 : 0)))), shownN++
        break
      }
      out.push(...cr)
      shownN++
    }
    const more = cards.length - shownN
    if (more > 0) {
      out.length = Math.min(out.length, rows - 1)
      out.push(fit([[`+${more} more`, dim]], iw, m))
    }
    return out
  }
  const pack = (names: string[], iw: number): string[][] => {
    const lines: string[][] = [[]]
    let used = 0
    for (const n of names) {
      const cur = lines[lines.length - 1]
      const need = m.vw(n) + (cur.length ? 2 : 0)
      if (cur.length && used + need > iw) lines.push([n]), (used = m.vw(n))
      else cur.push(n), (used += need)
    }
    return lines
  }
  const archRows = (names: string[], iw: number, rows: number): string[] => {
    if (rows <= 0) return []
    const lines = pack(names, iw).slice(0, rows)
    const last = () => lines[lines.length - 1]
    const hidden = () => names.length - lines.reduce((t, l) => t + l.length, 0)
    const tail = () => `  +${hidden()} more`
    while (hidden() > 0 && last().length > 1 && m.vw(last().join('  ') + tail()) > iw) last().pop()
    return lines.map((l, i) => fit([[l.join('  '), colorOf('Archived')], ...(i === lines.length - 1 && hidden() > 0 ? ([[tail(), dim]] as Seg[]) : [])], iw, m))
  }

  const cols: Column[] = ['Propose', 'Ready to apply', 'Apply', 'Review']
  const uns = by('unsupported')
  const arch = by('Archived').map((c) => c.name)
  const out: string[] = []
  const iwFull = width - 4

  if (width >= WIDE) {
    const w4 = (i: number) => Math.floor(width / 4) + (i < width % 4 ? 1 : 0)
    const nat = Math.max(1, ...cols.map((c) => by(c).reduce((t, x) => t + cardRows(x, c, 99, false).length, 0)))
    const unsRows = uns.length ? 2 + Math.min(uns.length, 2) : 0
    const aNat = Math.max(1, pack(arch, iwFull).length)
    const aRows = Math.max(1, Math.min(aNat, cap - (nat + 2) - 2 - unsRows))
    const h = Math.max(1, Math.min(nat, cap - 2 - (aRows + 2) - unsRows))
    const bodies = cols.map((col, i) => box(col, fill(col, by(col), h, w4(i) - 4, false).concat(Array(h).fill('')).slice(0, h).map((r) => (r ? r : ' '.repeat(w4(i) - 4))), w4(i)))
    for (let r = 0; r < h + 2; r++) out.push(bodies.map((b) => b[r]).join(''))
    if (uns.length) out.push(...box('unsupported', fill('unsupported', uns, Math.min(uns.length, 2), iwFull, true), width))
    out.push(...box('Archived', archRows(arch, iwFull, aRows).concat(Array(aRows).fill(' '.repeat(iwFull))).slice(0, aRows), width))
    return out
  }
  // Stacked: a row budget per box so no column starves the others; Apply and Review are served first, Archived last.
  const order: Column[] = ['Apply', 'Review', 'Ready to apply', 'Propose', 'unsupported']
  const want: Record<string, number> = Object.fromEntries(order.map((c) => [c, by(c).length]))
  const archWant = pack(arch, iwFull).length * (arch.length ? 1 : 0)
  const boxes = 4 + (uns.length ? 1 : 0) + 1
  let avail = Math.max(0, cap - 2 * boxes)
  const got: Record<string, number> = Object.fromEntries(order.map((c) => [c, 0]))
  let archGot = 0
  for (const c of order) if (want[c] > 0 && avail > 0) got[c]++, avail--
  if (archWant > 0 && avail > 0) archGot++, avail--
  for (let more = true; more && avail > 0; ) {
    more = false
    for (const c of order) if (avail > 0 && got[c] < want[c]) got[c]++, avail--, (more = true)
  }
  archGot += Math.min(avail, Math.max(0, archWant - archGot))
  for (const col of [...cols, ...(uns.length ? (['unsupported'] as Column[]) : [])]) out.push(...box(col, fill(col, by(col), got[col], iwFull, true), width))
  out.push(...box('Archived', archRows(arch, iwFull, archGot), width))
  return out
}
