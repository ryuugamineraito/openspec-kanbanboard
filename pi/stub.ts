// Test double for pi's ExtensionAPI / ctx, written from the types read in task 1 (pi 1.10.0). It records
// what the extension registers and draws, serves a fake `openspec` through exec, and fires events.
export type Fake = { completed: number; total: number; done?: number; schemaName?: string; docs?: Record<string, string> }
const ids = ['proposal', 'specs', 'design', 'tasks']
const REL = ['proposal.md', 'design.md', 'tasks.md', 'specs/cap/spec.md']
export const rootOf = (n: string) => `/work/openspec/changes/${n}`

export function makeStub(o: { hasUI?: boolean; mode?: 'tui' | 'rpc' | 'json' | 'print'; rows?: number } = {}) {
  const projects: Record<string, Fake> = {}
  const archived: string[] = []
  const handlers: Record<string, ((e: any, c: any) => any)[]> = {}
  const busHandlers: Record<string, ((d: unknown) => void)[]> = {}
  const s = {
    projects, archived,
    commands: {} as Record<string, any>,
    tools: [] as string[],
    execs: [] as { cmd: string; args: string[] }[],
    reads: [] as string[],
    widgets: [] as { key: string; lines: string[] | undefined; placement?: string }[],
    live: {} as Record<string, string[]>, // what is on screen now, by widget key
    notifies: [] as string[],
    customs: [] as any[],
    unsubs: 0,
    timers: [] as { f: () => void; ms: number; cleared: boolean; unrefd: boolean }[],
    missing: false as boolean | 'code',
    noRoot: false,
    failOpenspec: false,
    comp: null as any,
    done: undefined as undefined | { value: unknown },
  }
  const out = (x: unknown) => ({ code: 0, stdout: JSON.stringify(x), stderr: '', killed: false, truncated: false })
  const pi = {
    on: (ev: string, h: any) => ((handlers[ev] ??= []).push(h), () => void 0),
    registerCommand: (name: string, c: any) => (s.commands[name] = c),
    registerTool: (t: any) => s.tools.push(t?.name ?? '?'),
    events: {
      emit: (ch: string, d: unknown) => busHandlers[ch]?.forEach((h) => h(d)),
      on: (ch: string, h: (d: unknown) => void) => {
        ;(busHandlers[ch] ??= []).push(h)
        return () => {
          s.unsubs++
          busHandlers[ch] = busHandlers[ch].filter((x) => x !== h)
        }
      },
    },
    async exec(cmd: string, args: string[], _opts?: unknown) {
      s.execs.push({ cmd, args })
      if (s.missing === 'code') return { ...out({}), code: 1, stderr: 'spawn openspec ENOENT' } // what real pi does
      if (s.missing) throw new Error('spawn openspec ENOENT')
      if (s.noRoot) {
        const st = [{ severity: 'error', code: 'no_openspec_root', message: 'No OpenSpec root found from the current directory.', fix: 'Run openspec init to create a root here.' }]
        return { ...out({ changes: [], status: st }), code: 1 }
      }
      const [a, b, c] = args
      if (a === 'list' && b === '--archived') return out({ changes: archived.map((name) => ({ name })) })
      if (a === 'list') return out({ changes: Object.entries(projects).map(([name, p]) => ({ name, completedTasks: p.completed, totalTasks: p.total })) })
      const p = projects[c]
      p.docs ??= Object.fromEntries(REL.map((r) => [r, `# ${c} ${r}`]))
      const root = rootOf(c)
      const art = (id: string, f: (r: string) => boolean) => [id, { existingOutputPaths: Object.keys(p.docs!).filter(f).map((r) => `${root}/${r}`) }]
      return out({
        schemaName: p.schemaName ?? 'spec-driven',
        artifacts: ids.map((id, i) => ({ id, status: i < (p.done ?? 4) ? 'done' : 'ready' })),
        changeRoot: root,
        artifactPaths: Object.fromEntries([art('proposal', (r) => r === 'proposal.md'), art('design', (r) => r === 'design.md'), art('tasks', (r) => r === 'tasks.md'), art('specs', (r) => r.startsWith('specs/'))]),
      })
    },
  }
  const ctx = {
    hasUI: o.hasUI ?? true,
    mode: o.mode ?? 'tui',
    cwd: '/work',
    ui: {
      setWidget: (key: string, content: string[] | (() => { render(w: number): string[] }) | undefined, opts?: any) => {
        const lines = typeof content === 'function' ? content().render(80) : content // a component widget is drawn like pi does
        s.widgets.push({ key, lines, placement: opts?.placement })
        if (lines) s.live[key] = lines
        else delete s.live[key]
      },
      setStatus: () => {},
      notify: (m: string, _type?: string) => s.notifies.push(m),
      // Runs the factory like pi does and keeps the component; resolves when done() is called.
      custom(factory: any, opts: any) {
        s.customs.push(opts)
        return new Promise((resolve) => {
          const kb = { matches: (d: string, id: string) => KEYS[id] === d }
          s.comp = factory({ terminal: { rows: o.rows ?? 30 }, requestRender() {} }, {}, kb, (v: unknown) => ((s.done = { value: v }), resolve(v)))
        })
      },
    },
  }
  return Object.assign(s, {
    pi, ctx, readFile: async (p: string) => {
      s.reads.push(p)
      for (const [n, pr] of Object.entries(projects)) {
        const r = p.startsWith(rootOf(n) + '/') && pr.docs?.[p.slice(rootOf(n).length + 1)]
        if (typeof r === 'string') return r
      }
      throw new Error('ENOENT: no such file')
    },
    setInterval: (f: () => void, ms: number) => {
      const t: any = { f, ms, cleared: false, unrefd: false, unref: () => ((t.unrefd = true), t) }
      s.timers.push(t)
      return t
    },
    clearInterval: (t: any) => void (t.cleared = true),
    fire: async (ev: string, e: any = {}, c: any = ctx) => {
      for (const h of handlers[ev] ?? []) await h({ type: ev, ...e }, c)
    },
    emit: pi.events.emit,
    tick: async (ms: number) => {
      for (const t of s.timers.filter((t) => !t.cleared && t.ms === ms)) t.f()
      await flush()
    },
    flush,
  })
}

export const KEYS: Record<string, string> = {
  'tui.select.up': '\x1b[A', 'tui.select.down': '\x1b[B', 'tui.select.confirm': '\r', 'tui.select.cancel': '\x1b',
  'tui.select.pageUp': '\x1b[5~', 'tui.select.pageDown': '\x1b[6~',
}
export const K = { up: KEYS['tui.select.up'], down: KEYS['tui.select.down'], enter: '\r', esc: '\x1b', left: '\x1b[D', right: '\x1b[C', pgdn: '\x1b[6~' }

// Let the extension's fire-and-forget refreshes settle.
export async function flush() {
  for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0))
}
