import { openspec, type ReadFile, type Run } from './openspec.ts'

export type Tab = { label: string; path: string }

// shortcut: POSIX absolute paths only (what the CLI prints on macOS/Linux), upgrade when Windows paths must work.
// The path normalized, or null unless it lies strictly inside root (`..` resolved, whole segments compared).
export function insideRoot(root: string, path: string): string | null {
  if (!root.startsWith('/') || !path.startsWith('/')) return null
  const norm = (s: string) => {
    const out: string[] = []
    for (const seg of s.split('/')) seg === '..' ? out.pop() : seg && seg !== '.' && out.push(seg)
    return '/' + out.join('/')
  }
  const r = norm(root)
  const p = norm(path)
  return p.startsWith(r === '/' ? '/' : r + '/') ? p : null
}

// Tabs from `openspec status --json`: Tasks, Proposal, Design, then one per spec file; only existing files inside changeRoot.
export function docTabs(status: any): Tab[] {
  const root = status?.changeRoot
  if (typeof root !== 'string') return []
  const files = (id: string): string[] =>
    ((status.artifactPaths?.[id]?.existingOutputPaths ?? []) as unknown[]).flatMap((p) => (typeof p === 'string' ? (insideRoot(root, p) ?? []) : []))
  const one = (label: string, id: string) => files(id).slice(0, 1).map((path) => ({ label, path }))
  const specs = files('specs').map((path) => ({ label: path.split('/').slice(-2)[0], path }))
  return [...one('Tasks', 'tasks'), ...one('Proposal', 'proposal'), ...one('Design', 'design'), ...specs]
}

export async function loadTabs(run: Run, name: string): Promise<Tab[]> {
  return docTabs(await openspec(run, ['status', '--change', name, '--json']))
}

// A read that fails (missing, over the fs limit) becomes the error text shown in place.
export async function readDoc(readFile: ReadFile, path: string): Promise<{ text: string; error: boolean }> {
  try {
    return { text: await readFile(path), error: false }
  } catch (err: any) {
    return { text: `Could not read ${path}: ${String(err?.message ?? err)}`, error: true }
  }
}
