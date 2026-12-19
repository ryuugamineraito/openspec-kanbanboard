// pi entry point: a read-only OpenSpec board. A summary widget under the editor, a Claude-like board panel above it (open by default,
// /board toggles), a picker (/board open) and a document overlay (/board <change>) and activity hints. Registers no tool, writes nothing, runs only `openspec list|status ... --json` through argv.
import { artifactsDone, columnFor } from '../src/columns.ts'
import { changeFromInput, changeFromSpawnPrompt } from '../src/detect.ts'
import { loadTabs, readDoc } from '../src/docs.ts'
import { loadCards, openspec, type ReadFile, type Run } from '../src/openspec.ts'
import { ASCII, BOARD_MAX, BOARD_MAX_ALL, COLUMNS, PANEL_MAX, boardLines, panelLines, shown, sigOf, widgetLine, type Card, type Marker, type Meas, type View } from './format.ts'
import { BoardView, wrap, type Ctrl, type Detail, type Key } from './overlay.ts'

const WIDGET = 'openspec-board'
const PANEL = 'openspec-board-panel'
const WIDGET_MS = 30_000
const POLL_MS = 3_000
const PHASE: Record<string, Marker['phase']> = {
  'openspec-apply-change': 'Apply',
  'openspec-propose': 'Propose',
  'openspec-update-change': 'Update',
  'openspec-sync-specs': 'Sync',
  'openspec-archive-change': 'Archive',
}
// Raw sequences used only when no pi-tui is injected (tests).
const RAW: Record<string, string> = { left: '\x1b[D', right: '\x1b[C', tab: '\t' }

type Timer = ReturnType<typeof setInterval>
export type Deps = { meas?: Meas; setInterval?: (f: () => void, ms: number) => Timer; clearInterval?: (t: Timer) => void; readFile?: ReadFile; columns?: () => number; tui?: { Markdown: any; matchesKey: (d: string, k: string) => boolean; getMarkdownTheme: () => unknown } }

export function createExtension(deps: Deps = {}) {
  const every = deps.setInterval ?? setInterval
  const stop = deps.clearInterval ?? clearInterval
  const meas = deps.meas ?? ASCII
  const readFile: ReadFile = deps.readFile ?? (() => Promise.reject(new Error('no readFile given')))

  return function (pi: any): void {
    let active = false
    let ctx: any = null
    let cards: Card[] | null = null
    let markers: Record<string, Marker> = {}
    let error: string | null = null
    let noRoot = false
    let showAll = false
    let turnPending = false
    let signature = ''
    let lastWidget = ''
    let busy = false
    let again = false
    let inflight: Promise<void> | null = null
    let widgetTimer: Timer | null = null
    let unsubs: (() => void)[] = []
    let panel = false
    let panelTimer: Timer | null = null
    let overlay: { stop(): void } | null = null
    let installed = false // the TUI panel component is mounted once; it re-renders itself at the real width
    let tuiRef: any = null
    let userHidden = false
    let lastTool = 0

    const view = (): View => ({ cards, markers, error, noRoot })
    // pi.exec reports `code`; a missing binary may reject or give a non-zero code, both are handled by openspec().
    const run: Run = async (argv) => {
      const r = await pi.exec(argv[0], argv.slice(1), { cwd: ctx?.cwd, timeout: 15_000 })
      // Real pi: a missing binary resolves with code 1 and stderr "spawn openspec ENOENT" instead of rejecting.
      if (r.code !== 0 && /ENOENT/.test(r.stderr ?? '')) throw new Error(r.stderr.trim())
      return { exitCode: r.code, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
    }

    const toCard = (c: Awaited<ReturnType<typeof loadCards>>['cards'][number]): Card => ({
      input: c,
      name: c.name,
      schemaName: c.schemaName,
      completedTasks: c.completedTasks,
      totalTasks: c.totalTasks,
      artifactsDone: artifactsDone(c.artifacts),
      column: columnFor(c),
    })

    // Either the panel (above the editor) or the one-line summary (below it), never both.
    function drawWidget() {
      if (!active || !ctx?.hasUI) return
      const tui = ctx.mode === 'tui'
      try {
        if (panel && tui) {
          const sig = 'p' + JSON.stringify([view(), showAll])
          if (sig === lastWidget) return
          lastWidget = sig
          // A component widget: pi calls render(width) with the live terminal width, so a resize needs no redraw from us.
          if (!installed) {
            installed = true
            ctx.ui.setWidget(
              PANEL,
              (t: any, theme: any) => {
                tuiRef = t
                const paint = { fg: (c: string, x: string) => theme.fg(c, x), bold: (x: string) => theme.bold(x) }
                return { render: (w: number) => boardLines(view(), w, paint, meas, showAll ? BOARD_MAX_ALL : BOARD_MAX), invalidate() {} }
              },
              { placement: 'aboveEditor' },
            )
          } else tuiRef?.requestRender()
          return
        }
        const width = (deps.columns?.() ?? (globalThis as any).process?.stdout?.columns ?? 100) - 2
        const lines = panel ? panelLines(view(), width, PANEL_MAX) : [widgetLine(view())]
        const sig = (panel ? 'p' : 's') + lines.join('\n')
        if (sig === lastWidget) return
        lastWidget = sig
        // string[] only in rpc (components are not shown there)
        if (panel) ctx.ui.setWidget(PANEL, lines, { placement: 'aboveEditor' })
        else ctx.ui.setWidget(WIDGET, lines, { placement: 'belowEditor' })
      } catch {}
    }

    function setPanel(open: boolean) {
      if (open === panel) return
      panel = open
      installed = false
      tuiRef = null
      lastWidget = ''
      if (panelTimer) stop(panelTimer)
      panelTimer = null
      try { ctx.ui.setWidget(open ? WIDGET : PANEL, undefined) } catch {}
      if (open) {
        panelTimer = every(() => void refresh(), POLL_MS) // polls only while open
        panelTimer?.unref?.()
      } else showAll = false
      drawWidget()
    }

    function refresh(): Promise<void> {
      if (busy) {
        again = true
        return inflight!
      }
      busy = true
      inflight = (async () => {
        try {
          do {
            again = false
            await refreshOnce().catch(() => {}) // a failed poll must never stop the next one
          } while (again)
        } finally {
          busy = false
        }
      })()
      return inflight
    }

    async function refreshOnce() {
      const loaded = await loadCards(run, showAll)
      if (!active) return
      const next: Card[] = loaded.cards.map(toCard)
      if (!loaded.error) {
        for (const m of Object.values(markers)) {
          const card = next.find((c) => c.name === m.change)
          if (!card || sigOf(card) !== m.stateBefore) delete markers[m.change] // state moved: the marker's job is done
          else if ((turnPending || m.finished) && m.status === 'running') m.status = 'noprogress'
        }
        turnPending = false
      }
      error = loaded.error
      noRoot = !!loaded.noRoot
      cards = next
      if (!panel && !userHidden && !noRoot && !error) setPanel(true) // always visible once a root is found; /board hides it
      const sig = JSON.stringify([error, noRoot, cards, markers])
      if (sig !== signature) {
        signature = sig
        drawWidget()
      }
    }

    // Observe-only detection: never blocks or alters the event. Names are loaded on demand.
    async function detect(find: (names: string[]) => string | null, reload: (names: string[]) => boolean, m: Pick<Marker, 'executor' | 'phase' | 'description'>) {
      try {
        const names = () => (cards ?? []).map((c) => c.name)
        if (cards === null || reload(names())) await refresh()
        const card = cards?.find((c) => c.name === find(names()))
        if (!active || !card || markers[card.name]?.status === 'running') return
        markers[card.name] = { change: card.name, stateBefore: sigOf(card), status: 'running', ...m }
        signature = ''
        drawWidget()
      } catch {}
    }

    function onSubagentFinish(data: unknown) {
      try {
        const d = data as any
        if (!active || !d || typeof d.description !== 'string' || d.parentAgentId || d.workflowId) return // nested/workflow agents are not ours
        const m = Object.values(markers).find((x) => x.executor === 'subagent' && x.description === d.description)
        if (!m) return
        m.finished = true
      } catch {}
    }

    function shutdown() {
      active = false
      if (widgetTimer) stop(widgetTimer)
      widgetTimer = null
      if (panelTimer) stop(panelTimer)
      panelTimer = null
      panel = false
      installed = false
      tuiRef = null
      showAll = false
      overlay?.stop()
      overlay = null
      for (const u of unsubs.splice(0)) {
        try { u() } catch {}
      }
      try {
        if (ctx?.hasUI) {
          ctx.ui.setWidget(WIDGET, undefined)
          ctx.ui.setWidget(PANEL, undefined)
        }
      } catch {}
    }

    pi.on('session_start', async (_e: any, c: any) => {
      shutdown() // a second start without shutdown must not stack timers or listeners
      ctx = c
      userHidden = false
      markers = {} // transient: a restart must not leave a card stuck "running"
      cards = null
      signature = lastWidget = ''
      if (!c.hasUI) return // print/json: no widget, no polling, no detection
      active = true
      widgetTimer = every(() => void refresh(), WIDGET_MS)
      widgetTimer?.unref?.()
      for (const ev of ['subagents:completed', 'subagents:failed']) unsubs.push(pi.events.on(ev, onSubagentFinish))
      for (const ev of ['subagents:started', 'subagents:completed', 'subagents:failed']) unsubs.push(pi.events.on(ev, () => void refresh()))
      void refresh()
    })
    pi.on('session_shutdown', async () => shutdown())
    pi.on('turn_end', async (_e: any, c: any) => {
      if (!active) return
      ctx = c
      void refresh()
    })
    pi.on('agent_end', async () => {
      if (!active) return
      turnPending = true
      void refresh()
    })
    // Files written by the agent (task ticks) change the board; throttled because bash/edit can fire in bursts.
    pi.on('tool_execution_end', async (e: any) => {
      if (!active || !/^(write|edit|bash)$/i.test(e?.toolName ?? '') || Date.now() - lastTool < 1000) return
      lastTool = Date.now()
      void refresh()
    })
    pi.on('input', async (e: any) => {
      if (!active || typeof e?.text !== 'string') return
      const text = e.text
      const hit = (n: string[]) => changeFromInput(text, n)
      void detect((n) => hit(n)?.change ?? null, (n) => !hit(n) && /^\/skill:openspec-/.test(text.trim()), {
        executor: 'main',
        phase: PHASE[/^\/skill:(\S+)/.exec(text.trim())?.[1] ?? ''] ?? 'Apply',
      })
    })
    pi.on('tool_call', async (e: any) => {
      const prompt = e?.input?.prompt
      if (!active || e?.toolName !== 'Agent' || typeof prompt !== 'string' || !prompt.includes('openspec-apply-change')) return
      const description = typeof e.input.description === 'string' ? e.input.description : undefined
      void detect((n) => changeFromSpawnPrompt(prompt, n), () => true, { executor: 'subagent', phase: 'Apply', description })
    })

    // Document tabs of one change; archived and unsupported ones only get a message.
    async function load(card: Pick<Card, 'name'> & Partial<Card>, keepLabel?: string): Promise<Detail> {
      if (card.column === 'Archived' || card.column === 'unsupported') {
        const what = card.column === 'Archived' ? 'archived changes' : 'changes with an unsupported schema'
        return { name: card.name, tabs: [], sel: 0, fixed: true, body: { text: `Documents are not shown for ${what}.`, error: false } }
      }
      try {
        const tabs = await loadTabs(run, card.name)
        const sel = Math.max(0, tabs.findIndex((t) => t.label === keepLabel))
        return { name: card.name, tabs, sel, body: tabs.length ? await readDoc(readFile, tabs[sel].path) : { text: 'No documents yet.', error: false } }
      } catch (err: any) {
        return { name: card.name, tabs: [], sel: 0, body: { text: String(err?.message ?? err), error: true } }
      }
    }

    async function archivedNames(): Promise<string[]> {
      try {
        return ((await openspec(run, ['list', '--archived', '--json'])).changes as any[]).map((c) => (typeof c === 'string' ? c : c.name) as string)
      } catch {
        return []
      }
    }

    async function openDocs(name: string, c: any) {
      if (c.mode !== 'tui') return void c.ui.notify('Documents open only in the terminal UI', 'info')
      await refresh()
      const card = cards?.find((x) => x.name === name) ?? ((await archivedNames()).includes(name) ? { name, column: 'Archived' as const } : null)
      if (!card) return void c.ui.notify(`Unknown change: ${name}`, 'warning')
      const detail = await load(card)
      await c.ui.custom(
        (tui: any, _theme: any, kb: any, done: (r: unknown) => void) => {
          const matchKey = (d: string, k: string) => (deps.tui ? deps.tui.matchesKey(d, k) : d === RAW[k])
          let timer: Timer | null = null
          const stopTimer = () => {
            if (timer) stop(timer)
            timer = null
            overlay = null
          }
          const ctrl: Ctrl = {
            load,
            read: (path) => readDoc(readFile, path),
            md(text, width) {
              try {
                return new deps.tui!.Markdown(text, 1, 0, deps.tui!.getMarkdownTheme()).render(width) as string[]
              } catch {
                return wrap(text, width) // shortcut: plain wrapped text when Markdown is unavailable
              }
            },
            key(d): Key | null {
              if (kb.matches(d, 'tui.select.cancel')) return 'esc'
              if (kb.matches(d, 'tui.select.up')) return 'up'
              if (kb.matches(d, 'tui.select.down')) return 'down'
              if (kb.matches(d, 'tui.select.pageUp')) return 'pageUp'
              if (kb.matches(d, 'tui.select.pageDown')) return 'pageDown'
              if (matchKey(d, 'left')) return 'left'
              if (matchKey(d, 'right') || matchKey(d, 'tab')) return 'right'
              return null
            },
            rows: () => (tui.terminal?.rows ?? 30) - 6,
            render: () => tui.requestRender(),
            close: () => {
              stopTimer()
              done(undefined)
            },
          }
          const comp = new BoardView(ctrl, detail) as BoardView & { dispose(): void }
          comp.dispose = stopTimer
          timer = every(() => void comp.refreshDetail().catch(() => {}), POLL_MS) // polls only while open
          timer?.unref?.()
          overlay = { stop: stopTimer }
          return comp
        },
        // Sit just above the editor, widget and footer (about 6 rows); rows() above subtracts the same 6.
        { overlay: true, overlayOptions: { width: '90%', maxHeight: '85%', anchor: 'bottom-center', margin: { bottom: 6 } } },
      )
    }

    // pi's own selector: the panel cannot take focus, so cards are chosen here.
    async function pick(c: any) {
      if (c.mode !== 'tui') return void c.ui.notify('Documents open only in the terminal UI', 'info')
      await refresh()
      const list = [...(cards ?? [])].sort((a, b) => COLUMNS.indexOf(a.column) - COLUMNS.indexOf(b.column))
      if (!list.length) return void c.ui.notify('No changes to open', 'info')
      const options = list.map((x) => `${x.name}  (${shown(x, markers[x.name])}${x.totalTasks ? ` ${x.completedTasks}/${x.totalTasks}` : ''})`)
      const i = options.indexOf(await c.ui.select('Open change documents', options))
      if (i >= 0) await openDocs(list[i].name, c)
    }

    pi.registerCommand('board', {
      description: 'Show or hide the OpenSpec board panel (read-only); /board open, /board all, /board <change>',
      getArgumentCompletions: async (prefix: string) => {
        const names = [...new Set([...(cards ?? []).map((x) => x.name), ...(active ? await archivedNames() : [])])]
        return ['open', 'all', ...names].filter((n) => n.startsWith(prefix)).map((n) => ({ value: n, label: n }))
      },
      handler: async (args: string, c: any) => {
        if (!c.hasUI) return
        ctx = c
        if (!active) return
        const arg = (args ?? '').trim()
        if (arg === 'open') return void (await pick(c))
        if (arg && arg !== 'all') return void (await openDocs(arg, c))
        if (arg === 'all') {
          userHidden = false
          setPanel(true)
          showAll = !showAll
        } else {
          setPanel(!panel)
          userHidden = !panel
        }
        await refresh()
      },
    })
  }
}
