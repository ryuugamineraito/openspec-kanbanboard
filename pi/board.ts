// pi entry point: a read-only OpenSpec board. A widget under the editor, a /board overlay and activity
// hints. Registers no tool, writes nothing, runs only `openspec list|status ... --json` through argv.
import { artifactsDone, columnFor } from '../src/columns.ts'
import { changeFromInput, changeFromSpawnPrompt } from '../src/detect.ts'
import { loadTabs, readDoc } from '../src/docs.ts'
import { loadCards, type ReadFile, type Run } from '../src/openspec.ts'
import { shown, sigOf, widgetLine, type Card, type Marker, type View } from './format.ts'
import { BoardView, wrap, type Ctrl, type Detail, type Key } from './overlay.ts'

const WIDGET = 'openspec-board'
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
export type Deps = { setInterval?: (f: () => void, ms: number) => Timer; clearInterval?: (t: Timer) => void; readFile?: ReadFile; tui?: { Markdown: any; matchesKey: (d: string, k: string) => boolean; getMarkdownTheme: () => unknown } }

export function createExtension(deps: Deps = {}) {
  const every = deps.setInterval ?? setInterval
  const stop = deps.clearInterval ?? clearInterval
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
    let overlay: { render(): void; refreshDetail(): Promise<void>; stop(): void } | null = null

    const view = (): View => ({ cards, markers, error, noRoot })
    // pi.exec reports `code`; a missing binary may reject or give a non-zero code, both are handled by openspec().
    const run: Run = async (argv) => {
      const r = await pi.exec(argv[0], argv.slice(1), { cwd: ctx?.cwd, timeout: 15_000 })
      // Real pi: a missing binary resolves with code 1 and stderr "spawn openspec ENOENT" instead of rejecting.
      if (r.code !== 0 && /ENOENT/.test(r.stderr ?? '')) throw new Error(r.stderr.trim())
      return { exitCode: r.code, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
    }

    function drawWidget() {
      if (!active || !ctx?.hasUI) return
      const line = widgetLine(view())
      if (line === lastWidget) return
      lastWidget = line
      try {
        ctx.ui.setWidget(WIDGET, [line], { placement: 'belowEditor' })
      } catch {}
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
            await refreshOnce()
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
      const next: Card[] = loaded.cards.map((c) => ({
        input: c,
        name: c.name,
        schemaName: c.schemaName,
        completedTasks: c.completedTasks,
        totalTasks: c.totalTasks,
        artifactsDone: artifactsDone(c.artifacts),
        column: columnFor(c),
      }))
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
      const sig = JSON.stringify([error, noRoot, cards, markers])
      if (sig !== signature) {
        signature = sig
        drawWidget()
        overlay?.render()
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
        overlay?.render()
      } catch {}
    }

    function onSubagentFinish(data: unknown) {
      try {
        const d = data as any
        if (!active || !d || typeof d.description !== 'string' || d.parentAgentId || d.workflowId) return // nested/workflow agents are not ours
        const m = Object.values(markers).find((x) => x.executor === 'subagent' && x.description === d.description)
        if (!m) return
        m.finished = true
        void refresh()
      } catch {}
    }

    function shutdown() {
      active = false
      if (widgetTimer) stop(widgetTimer)
      widgetTimer = null
      overlay?.stop()
      overlay = null
      for (const u of unsubs.splice(0)) {
        try { u() } catch {}
      }
      try { ctx?.hasUI && ctx.ui.setWidget(WIDGET, undefined) } catch {}
    }

    pi.on('session_start', async (_e: any, c: any) => {
      shutdown() // a second start without shutdown must not stack timers or listeners
      ctx = c
      markers = {} // transient: a restart must not leave a card stuck "running"
      cards = null
      signature = lastWidget = ''
      if (!c.hasUI) return // print/json: no widget, no polling, no detection
      active = true
      widgetTimer = every(() => void refresh(), WIDGET_MS)
      widgetTimer?.unref?.()
      for (const ev of ['subagents:completed', 'subagents:failed']) unsubs.push(pi.events.on(ev, onSubagentFinish))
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

    pi.registerCommand('board', {
      description: 'Show the OpenSpec board (read-only)',
      handler: async (_args: string, c: any) => {
        if (!c.hasUI) return
        ctx = c
        if (!active) return
        await refresh()
        if (c.mode !== 'tui') return void c.ui.notify(widgetLine(view()), 'info') // rpc: custom components are not shown
        await c.ui.custom(
          (tui: any, _theme: any, kb: any, done: (r: unknown) => void) => {
            const matchKey = (d: string, k: string) => (deps.tui ? deps.tui.matchesKey(d, k) : d === RAW[k])
            let timer: Timer | null = null
            const ctrl: Ctrl = {
              view,
              showAll: () => showAll,
              toggleArchived: () => {
                showAll = !showAll
                void refresh()
              },
              async load(card, keepLabel) {
                if (card.column === 'Archived' || card.column === 'unsupported') {
                  const what = card.column === 'Archived' ? 'archived changes' : 'changes with an unsupported schema'
                  return { name: card.name, tabs: [], sel: 0, fixed: true, body: { text: `Documents are not shown for ${what}.`, error: false } } as Detail
                }
                try {
                  const tabs = await loadTabs(run, card.name)
                  const sel = Math.max(0, tabs.findIndex((t) => t.label === keepLabel))
                  return { name: card.name, tabs, sel, body: tabs.length ? await readDoc(readFile, tabs[sel].path) : { text: 'No documents yet.', error: false } }
                } catch (err: any) {
                  return { name: card.name, tabs: [], sel: 0, body: { text: String(err?.message ?? err), error: true } }
                }
              },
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
                if (kb.matches(d, 'tui.select.confirm')) return 'enter'
                if (kb.matches(d, 'tui.select.up')) return 'up'
                if (kb.matches(d, 'tui.select.down')) return 'down'
                if (kb.matches(d, 'tui.select.pageUp')) return 'pageUp'
                if (kb.matches(d, 'tui.select.pageDown')) return 'pageDown'
                if (matchKey(d, 'left')) return 'left'
                if (matchKey(d, 'right') || matchKey(d, 'tab')) return 'right'
                return d === 'a' ? 'a' : null
              },
              rows: () => tui.terminal?.rows ?? 30,
              render: () => tui.requestRender(),
              close: () => {
                stopTimer()
                done(undefined)
              },
            }
            const stopTimer = () => {
              if (timer) stop(timer)
              timer = null
              overlay = null
            }
            const comp = new BoardView(ctrl) as BoardView & { dispose(): void }
            comp.dispose = stopTimer
            timer = every(() => void refresh().then(() => comp.refreshDetail()).catch(() => {}), POLL_MS) // polls only while open
            timer?.unref?.()
            overlay = { render: ctrl.render, refreshDetail: () => comp.refreshDetail(), stop: stopTimer }
            return comp
          },
          { overlay: true, overlayOptions: { width: '90%', maxHeight: '85%', anchor: 'center' } },
        )
      },
    })
  }
}
