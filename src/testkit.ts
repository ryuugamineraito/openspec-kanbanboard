// Shared test fixtures: a fake `openspec` project, a Map-backed store and the pane props.
export const PANE = {
  plugin: 'openspec-board',
  component: 'Pane',
  requestId: 'board',
  surface: 'terminal',
  viewport: { columns: 100, rows: 30 },
  props: { title: 'OpenSpec board', isFocused: true, bodyColumns: 60, placement: 'inline', scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const ids = ['proposal', 'specs', 'design', 'tasks']
export type Fake = { schemaName?: string; done?: number; completed: number; total: number }

export function setup(on: any, opts: { submit?: (text: string) => any } = {}) {
  const projects: Record<string, Fake> = {}
  const archived: string[] = []
  const calls: string[][] = []
  const store = new Map<string, unknown>()
  const submitted: string[] = []
  const opened: any[] = []
  const registered: any[] = []
  let missing = false
  let noRoot = false
  let initResult: any = { exitCode: 0, stdout: '', stderr: '' }
  const artifacts = (n: number) => ids.map((id, i) => ({ id, status: i < n ? 'done' : 'ready', requires: [] }))

  on('process.run', (_$: any, e: any) => {
    calls.push(e.argv)
    if (missing) return { deny: 'spawn openspec ENOENT' }
    const [, cmd, a, b] = e.argv
    if (cmd === 'init') {
      if (initResult.exitCode === 0) noRoot = false
      return { value: initResult }
    }
    if (noRoot) {
      const st = [{ severity: 'error', code: 'no_openspec_root', message: 'No OpenSpec root found from the current directory.', fix: 'Run openspec init to create a root here.' }]
      return { value: { exitCode: 1, stdout: JSON.stringify({ changes: [], root: null, status: st }), stderr: '' } }
    }
    const out = (o: unknown) => ({ value: { exitCode: 0, stdout: JSON.stringify(o), stderr: '' } })
    if (cmd === 'list' && a === '--archived') return out({ changes: archived.map((name) => ({ name })) })
    if (cmd === 'list')
      return out({ changes: Object.entries(projects).map(([name, p]) => ({ name, completedTasks: p.completed, totalTasks: p.total })) })
    const p = projects[b]
    return out({ schemaName: p.schemaName ?? 'spec-driven', artifacts: artifacts(p.done ?? 4) })
  })
  on('session.cwd', () => ({ value: '/work' }))
  on('store.get', (_$: any, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_$: any, e: any) => (store.set(e.key, e.value), { value: undefined }))
  on('store.delete', (_$: any, e: any) => (store.delete(e.key), { value: undefined }))
  on('command.register', (_$: any, e: any) => (registered.push(e), { value: undefined }))
  on('ui.open', (_$: any, e: any) => (opened.push(e), { value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('prompt.submit', async (_$: any, e: any) => {
    submitted.push(e.text)
    return opts.submit ? opts.submit(e.text) : { text: e.text }
  })
  return { registered, projects, archived, calls, store, submitted, opened, setMissing: (v: boolean) => (missing = v), setNoRoot: (v: boolean) => (noRoot = v), setInit: (r: any) => (initResult = r) }
}

// All Text strings under a drawn node, depth first.
export function texts(node: any): string[] {
  if (typeof node === 'string') return [node]
  if (node?.type === 'Button') return [node.props.label]
  return (node?.children ?? []).flatMap(texts)
}

// The texts inside the column box whose header starts with `name `.
export function columnTexts(tree: any, name: string): string[] | null {
  const walk = (n: any): string[] | null => {
    if (!n || typeof n === 'string') return null
    const first = n.children?.[0]
    if (n.type === 'Box' && first?.type === 'Text' && texts(first).join('').startsWith(name + ' (')) return texts(n)
    for (const c of n.children ?? []) {
      const r = walk(c)
      if (r) return r
    }
    return null
  }
  return walk(tree)
}
