import type { ColumnInput } from './columns.ts'

export type RawCard = ColumnInput & { name: string }
export type Loaded = { error: string | null; noRoot?: boolean; cards: RawCard[] }
export type Run = (argv: string[]) => Promise<{ exitCode: number; stdout: string; stderr: string }>
export type ReadFile = (path: string) => Promise<string>
class NoRootError extends Error {}

// Only `openspec` is ever run, with the change name as a single argv element (no shell).
export async function openspec(run: Run, args: string[]): Promise<any> {
  const argv = ['openspec', ...args]
  let r
  try {
    r = await run(argv)
  } catch (err: any) {
    throw new Error('OpenSpec not available: ' + String(err?.message ?? err))
  }
  if (r.exitCode !== 0) {
    // The CLI reports errors as JSON on stdout: { status: [{ message, fix }] }.
    try {
      const e = JSON.parse(r.stdout)?.status?.find((s: any) => s.severity === 'error')
      if (e) throw new (e.code === 'no_openspec_root' ? NoRootError : Error)([e.message, e.fix].filter(Boolean).join(' '))
    } catch (err: any) {
      if (err.message && !(err instanceof SyntaxError)) throw err
    }
    throw new Error(`openspec ${args[0]} failed (exit ${r.exitCode}): ${String(r.stderr || r.stdout).trim().slice(0, 200)}`)
  }
  try {
    return JSON.parse(r.stdout)
  } catch {
    throw new Error('openspec ' + args[0] + ' returned output that is not JSON')
  }
}

// shortcut: cap of 5 recent archived, when to upgrade = if users want paging
const RECENT_ARCHIVED = 5

export async function loadCards(run: Run, showAllArchived: boolean): Promise<Loaded> {
  try {
    const list = await openspec(run, ['list', '--json'])
    const cards: RawCard[] = await Promise.all(
      (list.changes as any[]).map(async (c) => {
        const s = await openspec(run, ['status', '--change', c.name, '--json'])
        return {
          name: c.name,
          archived: false,
          schemaName: s.schemaName,
          artifacts: (s.artifacts as any[]).map((a) => ({ id: a.id, status: a.status })),
          completedTasks: c.completedTasks ?? 0,
          totalTasks: c.totalTasks ?? 0,
        }
      }),
    )
    const arch = await openspec(run, ['list', '--archived', '--json'])
    // Names are date-prefixed, so newest first is name descending.
    const names = (arch.changes as any[]).map((c) => (typeof c === 'string' ? c : c.name) as string).sort().reverse()
    for (const name of showAllArchived ? names : names.slice(0, RECENT_ARCHIVED)) {
      cards.push({ name, archived: true, schemaName: 'spec-driven', artifacts: [], completedTasks: 0, totalTasks: 0 })
    }
    return { error: null, cards }
  } catch (err: any) {
    return { error: String(err?.message ?? err), noRoot: err instanceof NoRootError, cards: [] }
  }
}
