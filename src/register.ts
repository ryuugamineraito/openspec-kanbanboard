import { artifactsDone, columnFor, type Column, type ColumnInput } from './columns.ts'
import { changeFromSkillText, changeFromSpawnPrompt } from './detect.ts'
import { loadTabs, readDoc, type Tab } from './docs.ts'
import { loadCards } from './openspec.ts'
import { bar, PHASE_COLOR } from './style.ts'

const PANE = 'board'
const REFRESH_MS = 3000
const TOOL = 'board_approve'
// Phase label shown for skills started in conversation (display only).
const SKILL_LABEL: Record<string, Marker['phase']> = {
  'openspec-apply-change': 'Apply',
  'openspec-propose': 'Propose',
  'openspec-update-change': 'Update',
  'openspec-sync-specs': 'Done',
  'openspec-archive-change': 'Done',
}
const COLUMNS: Column[] = ['Propose', 'Ready to apply', 'Apply', 'Review', 'Done']

type Executor = 'main' | 'subagent'
type Marker = {
  change: string
  phase: 'Propose' | 'Update' | 'Apply' | 'Done' // label only; the column never follows it
  executor: Executor
  startedAt: number
  stateBefore: string
  status: 'running' | 'noprogress'
}
type Card = {
  name: string
  column: Column // derived from files only; markers compare against this
  input: ColumnInput // lets the pane redraw the column with applyRunning
  schemaName: string
  artifactsDone: number
  completedTasks: number
  totalTasks: number
}

// Module state: the board is derived, only approvals (in $.store) feed the columns.
let isOpen = false
let showArchived = false
let error: string | null = null
let noRoot = false
let cards: Card[] | null = null
let markers: Record<string, Marker> = {}
let turnPending = false
let signature = ''
let busy = false
let again = false
// Document view (same pane). `fixed`: archived/unsupported, nothing to load or re-read.
type Detail = { name: string; tabs: Tab[]; sel: number; body: { text: string; error: boolean }; fixed?: boolean }
let detail: Detail | null = null

const sigOf = (c: Card) => JSON.stringify([c.column, c.completedTasks, c.totalTasks, c.artifactsDone])
// A running apply on a Ready to apply card is drawn in Apply; other markers never move a card.
// The marker keeps comparing sigOf (files-only column), so this display override cannot clear it.
const shown = (c: Card, m?: Marker) => columnFor({ ...c.input, applyRunning: m?.status === 'running' && m.phase === 'Apply' && c.column === 'Ready to apply' })
// Reads the tab list and the selected file again; a late answer for a closed or changed view is dropped.
async function loadDetail($: any, name: string, keepLabel?: string) {
  let next: Omit<Detail, 'name'>
  try {
    const tabs = await loadTabs($, name)
    const sel = Math.max(0, tabs.findIndex((t) => t.label === keepLabel))
    next = { tabs, sel, body: tabs.length ? await readDoc($, tabs[sel].path) : { text: 'No documents yet.', error: false } }
  } catch (err: any) {
    next = { tabs: [], sel: 0, body: { text: String(err?.message ?? err), error: true } }
  }
  if (detail?.name === name && !detail.fixed) detail = { name, ...next }
}

async function openCard($: any, c: Card) {
  if (c.column === 'Archived' || c.column === 'unsupported') {
    const what = c.column === 'Archived' ? 'archived changes' : 'changes with an unsupported schema'
    detail = { name: c.name, tabs: [], sel: 0, fixed: true, body: { text: `Documents are not shown for ${what}.`, error: false } }
    return redraw($)
  }
  detail = { name: c.name, tabs: [], sel: 0, body: { text: 'Loading...', error: false } }
  redraw($)
  await loadDetail($, c.name)
  redraw($)
}

async function selectTab($: any, i: number) {
  const d = detail
  if (!d?.tabs[i]) return
  d.sel = i
  const body = await readDoc($, d.tabs[i].path)
  if (detail === d && d.sel === i) d.body = body
  redraw($)
}

const redraw = ($: any) => $.ui.invalidate('ui.render')
const saveMarkers = ($: any) => $.store.set('markers', markers)

let inflight: Promise<void> | null = null
// A call during a refresh asks for one more pass and waits for the whole run.
function refresh($: any): Promise<void> {
  if (busy) {
    again = true
    return inflight!
  }
  busy = true
  inflight = (async () => {
    try {
      do {
        again = false
        await refreshOnce($)
      } while (again)
    } finally {
      busy = false
    }
  })()
  return inflight
}

async function refreshOnce($: any): Promise<void> {
  const loaded = await loadCards($, showArchived)
  const approvals = ((await $.store.get('approvals')) ?? {}) as Record<string, any>
  const next: Card[] = loaded.cards.map((c) => ({
    input: { ...c, approval: approvals[c.name] },
    name: c.name,
    schemaName: c.schemaName,
    completedTasks: c.completedTasks,
    totalTasks: c.totalTasks,
    artifactsDone: artifactsDone(c.artifacts),
    column: columnFor({ ...c, approval: approvals[c.name] }),
  }))
  if (!loaded.error) {
    let changed = false
    for (const m of Object.values(markers)) {
      const card = next.find((c) => c.name === m.change)
      if (!card || sigOf(card) !== m.stateBefore) {
        delete markers[m.change] // state moved (or the change is gone): the marker's job is done
        changed = true
      } else if (turnPending && m.status === 'running') {
        m.status = 'noprogress'
        changed = true
      }
    }
    turnPending = false
    if (changed) await saveMarkers($)
  }
  error = loaded.error
  noRoot = !!loaded.noRoot
  cards = next
  // The open view keeps its tab; the selected file is read again so ticked tasks show.
  if (detail && !detail.fixed) await loadDetail($, detail.name, detail.tabs[detail.sel]?.label)
  const sig = JSON.stringify([error, noRoot, cards, markers, detail])
  if (sig !== signature) {
    signature = sig
    redraw($)
  }
}

function ui($: any, e: any) {
  const { Box, Text, Button, Markdown } = $.ui.resolve(e)
  const T = (s: string, p: any = {}) => Text({ children: [s], wrap: 'truncate', ...p })

  const wide = (e.props?.bodyColumns ?? 0) >= 100
  const width = wide ? Math.floor((e.props.bodyColumns - 2) / COLUMNS.length) : undefined
  const list = cards ?? []
  const card = (c: Card) => {
    const m = markers[c.name]
    const sc = shown(c, m)
    const detail =
      sc === 'Propose' ? `artifacts ${c.artifactsDone}/4`
      : sc === 'Ready to apply' && c.totalTasks === 0 ? 'ready to apply'
      : ['Apply', 'Review', 'Done'].includes(sc) || (sc === 'Ready to apply' && c.totalTasks > 0) ? `${bar(c.completedTasks, c.totalTasks, 10)} ${c.completedTasks}/${c.totalTasks}`
      : ''
    const openBtn = (box: any) => Button({ key: `open-${c.name}`, onPress: () => openCard($, c), children: [box] })
    return openBtn(Box({
      flexDirection: 'column',
      borderStyle: 'round',
      borderColor: PHASE_COLOR[sc],
      children: [
        T(c.name, { bold: true }),
        ...(detail ? [T(detail, { dimColor: true })] : []),
        ...(sc === 'Review' ? [T('needs review', { color: PHASE_COLOR.Review, bold: true })] : []),
        ...(m?.status === 'running' ? [T(`running: ${m.phase} by ${m.executor === 'main' ? 'main agent' : 'subagent'}`, { color: 'yellow' })] : []),
        ...(m?.status === 'noprogress' ? [T(`no progress yet (${m.phase}, ${m.executor})`, { color: 'yellow' })] : []),
      ],
    }))
  }
  const col = (name: Column) => {
    const cs = list.filter((c) => shown(c, markers[c.name]) === name)
    return Box({ flexDirection: 'column', width, children: [T(`${name} (${cs.length})`, { bold: true, color: PHASE_COLOR[name] }), ...cs.map(card)] })
  }
  if (detail) {
    const d = detail
    return Box({
      flexDirection: 'column',
      children: [
        Box({ flexDirection: 'row', columnGap: 2, children: [Button({ key: 'back', label: 'Back', onPress: () => { detail = null; redraw($) } }), T(d.name, { bold: true })] }),
        Box({ flexDirection: 'row', columnGap: 2, children: d.tabs.map((t, i) => Button({ key: `tab-${i}`, label: i === d.sel ? `[${t.label}]` : t.label, onPress: () => selectTab($, i) })) }),
        Box({ overflowY: 'scroll', paddingRight: 3, children: [d.body.error ? T(d.body.text, { color: 'red', wrap: 'wrap' }) : d.tabs.length ? Markdown({ text: d.body.text }) : T(d.body.text, { dimColor: true, wrap: 'wrap' })] }),
      ],
    })
  }
  const unsupported = list.filter((c) => c.column === 'unsupported')
  return Box({
    flexDirection: 'column',
    children: [
      Box({
        flexDirection: 'row',
        columnGap: 2,
        children: [
          Button({ key: 'toggle-archived', label: showArchived ? 'Hide archived' : 'Show archived', onPress: () => { showArchived = !showArchived; redraw($); void refresh($) } }),
          Button({ key: 'reload', label: 'Refresh', onPress: () => void refresh($) }),
        ],
      }),
      ...(error ? [T(error, { color: 'red' })] : []),
      ...(noRoot ? [T('Ask the agent to run `openspec init`.', { dimColor: true })] : []),
      ...(cards && !error && list.length === 0 ? [T('No changes.', { dimColor: true })] : []),
      Box({ flexDirection: wide ? 'row' : 'column', children: [...COLUMNS.map(col), ...(showArchived ? [col('Archived')] : [])] }),
      ...(unsupported.length
        ? [T('Unsupported', { bold: true }), ...unsupported.map((c) => Button({ key: `open-${c.name}`, onPress: () => openCard($, c), children: [T(`${c.name} (unsupported schema: ${c.schemaName})`, { dimColor: true })] }))]
        : []),
    ],
  })
}

// The one approval write: used only by the board_approve tool, after Claude Code's permission prompt.
async function recordApproval($: any, c: Card) {
  const approvals = ((await $.store.get('approvals')) ?? {}) as Record<string, any>
  approvals[c.name] = { change: c.name, completedTasks: c.completedTasks, totalTasks: c.totalTasks, approvedAt: new Date().toISOString() }
  await $.store.set('approvals', approvals)
  await refresh($)
  redraw($)
}

// Work seen in conversation: mark the named change (keeps a running marker, replaces a noprogress one).
function markExternal($: any, change: string | null, executor: Executor, phase: Marker['phase']) {
  const card = cards?.find((c) => c.name === change)
  if (!card || markers[card.name]?.status === 'running') return
  markers[card.name] = { change: card.name, phase, executor, startedAt: Date.now(), stateBefore: sigOf(card), status: 'running' }
  void saveMarkers($)
  redraw($)
}

// Fire and forget: the hook has already passed the event on. Names are loaded on demand, even with the pane closed.
async function detectAndMark($: any, find: (names: string[]) => string | null, reload: (names: string[]) => boolean, executor: Executor, phase: Marker['phase']) {
  try {
    const names = () => (cards ?? []).map((c) => c.name)
    if (cards === null || reload(names())) await refresh($)
    markExternal($, find(names()), executor, phase)
  } catch {}
}

function startTimer($: any) {
  // Polling only while the pane is open: no CLI calls while closed.
  $.clock.every(REFRESH_MS, () => {
    if (isOpen) refresh($).catch(() => {})
  })
}

export function register(on: any, options?: any) {
  on('session.start', async ($: any, e: any, next: any) => {
    markers = {} // markers are transient: a restart must not leave a card stuck "running"
    await $.store.delete('markers')
    startTimer($)
    try {
      await $.command.register({ name: 'board', description: 'Show OpenSpec changes as a kanban board' })
    } catch {}
    try {
      await $.tool.register({
        name: TOOL,
        description:
          'Ask the user to approve an OpenSpec change that is in Review on the board. Call it ONLY when the user asked you to approve the change. Claude Code asks the user for permission first; the approval is recorded only if they allow the call.',
        inputSchema: { type: 'object', properties: { change: { type: 'string', description: 'The change name' } }, required: ['change'] },
      })
    } catch {}
    return next(e)
  })

  on('command.run', { command: 'board' }, async ($: any) => {
    isOpen = true
    await $.ui.open({ id: PANE, title: 'OpenSpec board', focus: true, closeOnEscape: true })
    await refresh($)
    return {}
  })

  on('ui.close', async ($: any, e: any, next: any) => {
    if (e.id === PANE) isOpen = false
    return next(e)
  })

  on('ui.render', { component: 'Pane' }, async ($: any, e: any, next: any) => {
    if (e.requestId !== PANE) return next(e)
    return ui($, e)
  })

  for (const [skill, label] of Object.entries(SKILL_LABEL)) {
    on('skill.prompt', { skill }, async ($: any, e: any, next: any) => {
      const arg = /^ARGUMENTS:(.*)$/.exec((String(e.text).trimEnd().split('\n').pop() ?? '').trim())?.[1].trim()
      void detectAndMark($, (n) => changeFromSkillText(e.text, n), (n) => !!arg && !n.includes(arg), 'main', label)
      return next(e)
    })
  }

  // $.tool.register finding (types: Tool.register, ToolSpec): it only declares name, description and inputSchema; the call is
  // served by a hook on { tool: 'mcp__<plugin>__board_approve' } at tool.run, which receives the same `$`, so the handler CAN
  // open the pane ($.ui.open) and redraw. No toast/pending-flag fallback is needed. { deny: text } is the error result.
  // Every call asks the user (Claude Code's permission prompt); a permissive mode or an always-allow rule may skip it (unverified).
  on('tool.check', { tool: `mcp__openspec-board__${TOOL}` }, async (_$: any, e: any) => ({
    decision: 'ask',
    reason: `Approve ${(e.input as any)?.change} on the board?`,
  }))

  on('tool.run', { tool: `mcp__openspec-board__${TOOL}` }, async ($: any, e: any) => {
    await refresh($)
    const card = cards?.find((c) => c.name === e.change)
    if (!card) return { deny: `Unknown change: ${e.change}` }
    if (card.column !== 'Review') return { deny: `${card.name} is not in Review (it is in ${card.column}); only Review changes can be approved.` }
    await recordApproval($, card) // reached only after tool.check's ask was allowed
    return { result: `approved ${card.name}` }
  })

  on('agent.spawn', async ($: any, e: any, next: any) => {
    void detectAndMark($, (n) => changeFromSpawnPrompt(e.prompt, n), () => String(e.prompt).includes('openspec-apply-change'), 'subagent', 'Apply')
    return next(e)
  })

  on('turn.complete', async ($: any, e: any, next: any) => {
    // Main session only; an aborted main turn also ends here (e.isAborted). Subagent turns carry agentId.
    if (e.agentId === undefined) {
      turnPending = true
      if (isOpen) refresh($).catch(() => {})
    }
    return next(e)
  })
}
