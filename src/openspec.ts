import type { ColumnInput } from './columns.ts'

export type RawCard = Omit<ColumnInput, 'approval'> & { name: string }
export type Loaded = { error: string | null; noRoot?: boolean; cards: RawCard[] }
export const INIT_ARGV = ['openspec', 'init', '--tools', 'claude', '--scope', 'project', '--no-animation']
class NoRootError extends Error {}

// Only `openspec` is ever run, with the change name as a single argv element (no shell).
async function openspec($: any, args: string[]): Promise<any> {
  const argv = ['openspec', ...args]
  let r
  try {
    r = await $.process.run(argv)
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

export async function loadCards($: any, includeArchived: boolean): Promise<Loaded> {
  try {
    const list = await openspec($, ['list', '--json'])
    const cards: RawCard[] = await Promise.all(
      (list.changes as any[]).map(async (c) => {
        const s = await openspec($, ['status', '--change', c.name, '--json'])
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
    if (includeArchived) {
      const arch = await openspec($, ['list', '--archived', '--json'])
      for (const c of arch.changes as any[]) {
        const name = typeof c === 'string' ? c : c.name
        cards.push({ name, archived: true, schemaName: 'spec-driven', artifacts: [], completedTasks: 0, totalTasks: 0 })
      }
    }
    return { error: null, cards }
  } catch (err: any) {
    return { error: String(err?.message ?? err), noRoot: err instanceof NoRootError, cards: [] }
  }
}

// Runs only after the user confirms in the pane. Throws the command's output on failure.
export async function runInit($: any): Promise<void> {
  const r = await $.process.run(INIT_ARGV)
  if (r.exitCode !== 0) {
    const out = [r.stdout, r.stderr].map((x) => String(x ?? '').trim()).filter(Boolean).join('\n')
    throw new Error(out.slice(0, 1000) || `openspec init failed (exit ${r.exitCode})`)
  }
}
