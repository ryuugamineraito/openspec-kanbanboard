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
// docs: relative path -> file text (default: proposal, design, tasks and one spec); broken: listed by the CLI but unreadable.
export type Fake = { schemaName?: string; done?: number; completed: number; total: number; docs?: Record<string, string>; broken?: string[] }
const rel = ['proposal.md', 'design.md', 'tasks.md', 'specs/cap/spec.md']
const rootOf = (n: string) => `/work/openspec/changes/${n}`

export function setup(on: any) {
  const projects: Record<string, Fake> = {}
  const archived: string[] = []
  const calls: string[][] = []
  const reads: string[] = []
  const store = new Map<string, unknown>()
  const opened: any[] = []
  const registered: any[] = []
  let missing = false
  let noRoot = false
  const artifacts = (n: number) => ids.map((id, i) => ({ id, status: i < n ? 'done' : 'ready', requires: [] }))

  on('process.run', (_$: any, e: any) => {
    calls.push(e.argv)
    if (missing) return { deny: 'spawn openspec ENOENT' }
    const [, cmd, a, b] = e.argv
    if (noRoot) {
      const st = [{ severity: 'error', code: 'no_openspec_root', message: 'No OpenSpec root found from the current directory.', fix: 'Run openspec init to create a root here.' }]
      return { value: { exitCode: 1, stdout: JSON.stringify({ changes: [], root: null, status: st }), stderr: '' } }
    }
    const out = (o: unknown) => ({ value: { exitCode: 0, stdout: JSON.stringify(o), stderr: '' } })
    if (cmd === 'list' && a === '--archived') return out({ changes: archived.map((name) => ({ name })) })
    if (cmd === 'list')
      return out({ changes: Object.entries(projects).map(([name, p]) => ({ name, completedTasks: p.completed, totalTasks: p.total })) })
    const p = projects[b]
    p.docs ??= Object.fromEntries(rel.map((r) => [r, `# ${b} ${r}`]))
    const root = rootOf(b)
    const listed = (f: (r: string) => boolean) => [...Object.keys(p.docs), ...(p.broken ?? [])].filter(f).map((r) => `${root}/${r}`)
    const art = (id: string, f: (r: string) => boolean) => [id, { existingOutputPaths: listed(f) }]
    const artifactPaths = Object.fromEntries([
      art('proposal', (r) => r === 'proposal.md'),
      art('design', (r) => r === 'design.md'),
      art('tasks', (r) => r === 'tasks.md'),
      art('specs', (r) => r.startsWith('specs/')),
    ])
    return out({ schemaName: p.schemaName ?? 'spec-driven', artifacts: artifacts(p.done ?? 4), changeRoot: root, artifactPaths })
  })
  on('fs.read', (_$: any, e: any) => {
    reads.push(e.path)
    for (const [n, p] of Object.entries(projects)) {
      const r = e.path.startsWith(rootOf(n) + '/') && p.docs?.[e.path.slice(rootOf(n).length + 1)]
      if (typeof r === 'string') return { value: r }
    }
    return { deny: 'ENOENT: no such file' }
  })
  on('session.cwd', () => ({ value: '/work' }))
  on('store.get', (_$: any, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_$: any, e: any) => (store.set(e.key, e.value), { value: undefined }))
  on('store.delete', (_$: any, e: any) => (store.delete(e.key), { value: undefined }))
  on('command.register', (_$: any, e: any) => (registered.push(e), { value: undefined }))
  on('ui.open', (_$: any, e: any) => (opened.push(e), { value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  return { reads, registered, projects, archived, calls, store, opened, setMissing: (v: boolean) => (missing = v), setNoRoot: (v: boolean) => (noRoot = v) }
}

// All Text strings under a drawn node, depth first.
export function texts(node: any): string[] {
  if (typeof node === 'string') return [node]
  if (node?.type === 'Button' && !node.children?.length) return [node.props.label]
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
