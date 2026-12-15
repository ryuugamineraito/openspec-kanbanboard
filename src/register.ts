import { artifactsDone, columnFor, type Column, type ColumnInput } from './columns.ts'
import { changeFromSkillText, changeFromSpawnPrompt } from './detect.ts'
import { dispatchText, phaseFor, PHASES, type Executor, type Phase } from './dispatch.ts'
import { INIT_ARGV, loadCards, runInit } from './openspec.ts'

const PANE = 'board'
const REFRESH_MS = 3000
const TOOL = 'board_approve'
// Phase label shown for skills started in conversation (display only).
const SKILL_LABEL: Record<string, Marker['phase']> = {
  'openspec-propose': 'Propose',
  'openspec-update-change': 'Update',
  'openspec-sync-specs': 'Done',
  'openspec-archive-change': 'Done',
}
const COLUMNS: Column[] = ['Propose', 'Ready to apply', 'Apply', 'Review', 'Done']

type Marker = {
  change: string
  phase: Phase | 'Update' // label only for phases started in conversation; the column never follows it
  executor: Executor
  startedAt: number
  stateBefore: string
  status: 'running' | 'noprogress' | 'refused'
  begun: boolean // $.prompt.submit resolved, i.e. the turn started
  reason?: string
}
type Card = {
  name: string
  column: Column // derived from files only; markers and dispatch compare against this
  input: ColumnInput // lets the pane redraw the column with applyRunning
  schemaName: string
  artifactsDone: number
  completedTasks: number
  totalTasks: number
}
type Mode = { kind: 'dispatch' | 'approve'; card: Card; executor: Executor; feedback: string; isReview: boolean }

// Module state: the board is derived, only approvals (in $.store) feed the columns.
let isOpen = false
let showArchived = false
let error: string | null = null
let noRoot = false
let initCwd: string | null = null // set while the init confirm view is shown
let initError = ''
let cards: Card[] | null = null
let markers: Record<string, Marker> = {}
let mode: Mode | null = null
let notice = ''
let turnPending = false
let signature = ''
let busy = false
let again = false

const sigOf = (c: Card) => JSON.stringify([c.column, c.completedTasks, c.totalTasks, c.artifactsDone])
// A running apply (Ready to apply card) or request-changes (Review card) is drawn in Apply; other markers never move a card.
// The marker keeps comparing sigOf (files-only column), so this display override cannot clear it.
const shown = (c: Card, m?: Marker) =>
  columnFor({
    ...c.input,
    applyRunning: m?.status === 'running' && (c.column === 'Review' ? m.phase === 'Review' : m.phase === 'Ready to apply' || m.phase === 'Apply'),
  })
const redraw = ($: any) => $.ui.invalidate('ui.render')
const saveMarkers = ($: any) => $.store.set('markers', markers)

async function refresh($: any): Promise<void> {
  if (busy) {
    again = true
    return
  }
  busy = true
  try {
    do {
      again = false
      await refreshOnce($)
    } while (again)
  } finally {
    busy = false
  }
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
      } else if (turnPending && m.status === 'running' && m.begun) {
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
  const sig = JSON.stringify([error, noRoot, initError, initCwd, cards, markers, mode, notice])
  if (sig !== signature) {
    signature = sig
    redraw($)
  }
}

function ui($: any, e: any) {
  const { Box, Text, Button, Select, Input } = $.ui.resolve(e)
  const T = (s: string, p: any = {}) => Text({ children: [s], wrap: 'truncate', ...p })
  const set = (fn: () => void) => () => {
    fn()
    redraw($)
  }

  if (initCwd !== null) {
    return Box({
      flexDirection: 'column',
      children: [
        T('Initialize OpenSpec here?', { bold: true }),
        T('Folder: ' + initCwd),
        T('Command: ' + INIT_ARGV.join(' ')),
        Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            Button({ key: 'init-confirm', label: 'Confirm', onPress: () => void confirmInit($) }),
            Button({ key: 'init-cancel', label: 'Cancel', onPress: set(() => { initCwd = null }) }),
          ],
        }),
      ],
    })
  }
  if (mode) return dialog($, { Box, Button, Select, Input }, T, set)

  const wide = (e.props?.bodyColumns ?? 0) >= 100
  const width = wide ? Math.floor((e.props.bodyColumns - 2) / COLUMNS.length) : undefined
  const list = cards ?? []
  const card = (c: Card) => {
    const m = markers[c.name]
    const phase = phaseFor(c.column)
    const sc = shown(c, m)
    const detail =
      sc === 'Propose' ? `artifacts ${c.artifactsDone}/4`
      : sc === 'Ready to apply' ? 'ready to apply'
      : ['Apply', 'Review', 'Done'].includes(sc) ? `tasks ${c.completedTasks}/${c.totalTasks}`
      : ''
    const act = (label: string, key: string, kind: 'dispatch' | 'approve') =>
      Button({
        key: key + '-' + c.name,
        label,
        onPress: () => request($, c, kind),
      })
    return Box({
      flexDirection: 'column',
      borderStyle: 'round',
      children: [
        T(c.name, { bold: true }),
        ...(detail ? [T(detail, { dimColor: true })] : []),
        ...(m?.status === 'running' ? [T(`running: ${m.phase} by ${m.executor === 'main' ? 'main agent' : 'subagent'}`, { color: 'yellow' })] : []),
        ...(m?.status === 'noprogress' ? [T(`no progress yet (${m.phase}, ${m.executor})`, { color: 'yellow' })] : []),
        ...(m?.status === 'refused' ? [T('dispatch refused: ' + m.reason, { color: 'red' })] : []),
        ...(phase ? [act(PHASES[phase], 'act', 'dispatch')] : []),
        ...(c.column === 'Review' ? [act('Approve', 'approve', 'approve')] : []),
      ],
    })
  }
  const col = (name: Column) => {
    const cs = list.filter((c) => shown(c, markers[c.name]) === name)
    return Box({ flexDirection: 'column', width, children: [T(`${name} (${cs.length})`, { bold: true }), ...cs.map(card)] })
  }
  const unsupported = list.filter((c) => c.column === 'unsupported')
  return Box({
    flexDirection: 'column',
    children: [
      Box({
        flexDirection: 'row',
        columnGap: 2,
        children: [
          Button({ key: 'toggle-archived', label: showArchived ? 'Hide archived' : 'Show archived', onPress: set(() => { showArchived = !showArchived; void refresh($) }) }),
          Button({ key: 'reload', label: 'Refresh', onPress: () => void refresh($) }),
        ],
      }),
      ...(notice ? [T(notice, { color: 'yellow' })] : []),
      ...(error ? [T(error, { color: 'red' })] : []),
      ...(noRoot
        ? [
            ...(initError ? [T('Initialization failed: ' + initError, { color: 'red' })] : []),
            Button({ key: 'init', label: 'Initialize OpenSpec here', onPress: () => void startInit($) }),
          ]
        : []),
      ...(cards && !error && list.length === 0 ? [T('No changes.', { dimColor: true })] : []),
      Box({ flexDirection: wide ? 'row' : 'column', children: [...COLUMNS.map(col), ...(showArchived ? [col('Archived')] : [])] }),
      ...(unsupported.length
        ? [T('Unsupported', { bold: true }), ...unsupported.map((c) => T(`${c.name} (unsupported schema: ${c.schemaName})`, { dimColor: true }))]
        : []),
    ],
  })
}

function dialog($: any, { Box, Button, Select, Input }: any, T: any, set: (fn: () => void) => () => void) {
  const m = mode!
  const c = m.card
  if (m.kind === 'approve') {
    return Box({
      flexDirection: 'column',
      children: [
        T(`Approve ${c.name}? ${c.completedTasks}/${c.totalTasks} tasks complete.`, { bold: true }),
        Box({
          flexDirection: 'row',
          columnGap: 2,
          children: [
            Button({ key: 'confirm', label: 'Confirm approval', onPress: () => void approve($) }),
            Button({ key: 'cancel', label: 'Cancel', onPress: set(() => { mode = null }) }),
          ],
        }),
      ],
    })
  }
  const phase = phaseFor(c.column)!
  return Box({
    flexDirection: 'column',
    children: [
      T(`${m.isReview ? 'Request changes' : PHASES[phase]}: ${c.name}`, { bold: true }),
      ...(notice ? [T(notice, { color: 'yellow' })] : []),
      ...(m.isReview
        ? [Input({ key: 'feedback', label: 'Feedback', placeholder: 'What should change?', value: m.feedback, onInput: (v: string) => { m.feedback = v }, onSubmit: (v: string) => { m.feedback = v } })]
        : []),
      Select({
        key: 'executor',
        label: 'Executor',
        value: m.executor,
        options: [{ value: 'main', label: 'Main agent' }, { value: 'subagent', label: 'Subagent' }],
        onSelect: (v: string) => { m.executor = v as Executor; redraw($) },
      }),
      Box({
        flexDirection: 'row',
        columnGap: 2,
        children: [
          Button({ key: 'confirm', label: 'Confirm', onPress: () => confirmDispatch($) }),
          Button({ key: 'cancel', label: 'Cancel', onPress: set(() => { mode = null; notice = '' }) }),
        ],
      }),
    ],
  })
}

async function startInit($: any) {
  initError = ''
  initCwd = await $.session.cwd()
  redraw($)
}

async function confirmInit($: any) {
  initCwd = null
  try {
    await runInit($)
    initError = ''
  } catch (err: any) {
    initError = String(err?.message ?? err)
  }
  await refresh($)
  redraw($)
}

function request($: any, card: Card, kind: 'dispatch' | 'approve') {
  notice = ''
  if (kind === 'dispatch' && markers[card.name]?.status === 'running') {
    notice = `Work is already running on ${card.name}.`
  } else {
    mode = { kind, card, executor: 'main', feedback: '', isReview: kind === 'dispatch' && card.column === 'Review' }
  }
  redraw($)
}

// The one approval write: used by the board's Confirm and by the board_approve tool (after Claude Code's permission prompt).
async function recordApproval($: any, c: Card) {
  const approvals = ((await $.store.get('approvals')) ?? {}) as Record<string, any>
  approvals[c.name] = { change: c.name, completedTasks: c.completedTasks, totalTasks: c.totalTasks, approvedAt: new Date().toISOString() }
  await $.store.set('approvals', approvals)
  await refresh($)
  redraw($)
}

async function approve($: any) {
  const c = mode!.card
  mode = null
  await recordApproval($, c)
}

function confirmDispatch($: any) {
  const m = mode!
  const c = m.card
  const phase = phaseFor(c.column)!
  if (m.isReview && !m.feedback.trim()) {
    notice = 'Feedback is required to request changes.'
    return redraw($)
  }
  if (markers[c.name]?.status === 'running') {
    mode = null
    notice = `Work is already running on ${c.name}.`
    return redraw($)
  }
  const marker: Marker = { change: c.name, phase, executor: m.executor, startedAt: Date.now(), stateBefore: sigOf(c), status: 'running', begun: false }
  markers[c.name] = marker
  mode = null
  notice = ''
  void saveMarkers($)
  redraw($)
  const text = dispatchText({ change: c.name, phase, executor: m.executor, feedback: m.feedback })
  const refuse = (reason: string) => {
    if (markers[c.name] !== marker) return
    marker.status = 'refused'
    marker.reason = reason
    void saveMarkers($)
    redraw($)
  }
  // Not awaited: it resolves when the turn starts, which can be a long time away.
  $.prompt.submit({ text }).then(
    (r: any) => {
      if (r?.drop) return refuse(String(r.drop))
      marker.begun = true
    },
    (err: any) => refuse(String(err?.message ?? err)),
  )
}

// An apply started by conversation: mark the named change like a board dispatch (never touches an existing marker).
function markExternal($: any, change: string | null, executor: Executor, phase: Marker['phase'] = 'Apply') {
  const card = cards?.find((c) => c.name === change)
  if (!card || markers[card.name]) return
  markers[card.name] = { change: card.name, phase, executor, startedAt: Date.now(), stateBefore: sigOf(card), status: 'running', begun: true }
  void saveMarkers($)
  redraw($)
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
    mode = null
    initCwd = null
    notice = ''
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

  on('skill.prompt', { skill: 'openspec-apply-change' }, async ($: any, e: any, next: any) => {
    try {
      markExternal($, changeFromSkillText(e.text, (cards ?? []).map((c) => c.name)), 'main')
    } catch {}
    return next(e)
  })

  for (const [skill, label] of Object.entries(SKILL_LABEL)) {
    on('skill.prompt', { skill }, async ($: any, e: any, next: any) => {
      try {
        markExternal($, changeFromSkillText(e.text, (cards ?? []).map((c) => c.name)), 'main', label)
      } catch {}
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
    try {
      markExternal($, changeFromSpawnPrompt(e.prompt, (cards ?? []).map((c) => c.name)), 'subagent')
    } catch {}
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
