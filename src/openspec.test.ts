import { expect, test } from 'claude-code/testing'
import { INIT_ARGV, loadCards, runInit } from './openspec.ts'

const ok = (o: unknown) => ({ exitCode: 0, stdout: JSON.stringify(o), stderr: '' })
const status = (schemaName: string) => ({ schemaName, artifacts: [{ id: 'proposal', status: 'done', requires: [] }] })

function fake(handler: (argv: string[]) => any) {
  const calls: string[][] = []
  return { calls, $: { process: { run: async (argv: string[]) => (calls.push(argv), handler(argv)) } } }
}

test('parses list and status fields, change name is one argv element', async () => {
  const { $, calls } = fake((argv) =>
    argv[1] === 'list'
      ? ok({ changes: [{ name: 'a b', completedTasks: 2, totalTasks: 5, status: 'in-progress' }] })
      : ok(status('spec-driven')),
  )
  const r = await loadCards($, false)
  expect(r.error).toBe(null)
  expect(r.cards).toEqual([
    { name: 'a b', archived: false, schemaName: 'spec-driven', artifacts: [{ id: 'proposal', status: 'done' }], completedTasks: 2, totalTasks: 5 },
  ])
  expect(calls).toEqual([['openspec', 'list', '--json'], ['openspec', 'status', '--change', 'a b', '--json']])
})

test('archived changes are loaded only when asked', async () => {
  const h = (argv: string[]) => (argv.includes('--archived') ? ok({ changes: [{ name: 'old' }] }) : ok({ changes: [] }))
  const a = fake(h)
  expect((await loadCards(a.$, false)).cards).toEqual([])
  const r = await loadCards(fake(h).$, true)
  expect(r.cards.map((c) => [c.name, c.archived])).toEqual([['old', true]])
})

test('non-zero exit code is an error with no cards', async () => {
  const { $ } = fake(() => ({ exitCode: 1, stdout: '', stderr: 'No OpenSpec root' }))
  const r = await loadCards($, false)
  expect(r.cards).toEqual([])
  expect(r.error).toContain('No OpenSpec root')
})

test('no OpenSpec root shows the CLI message and fix', async () => {
  const out = { changes: [], root: null, status: [{ severity: 'error', code: 'no_openspec_root', message: 'No OpenSpec root found from the current directory.', fix: 'Run openspec init to create a root here.' }] }
  const { $ } = fake(() => ({ exitCode: 1, stdout: JSON.stringify(out), stderr: '' }))
  const r = await loadCards($, false)
  expect(r.cards).toEqual([])
  expect(r.error).toBe('No OpenSpec root found from the current directory. Run openspec init to create a root here.')
  expect(r.noRoot).toBe(true)
})

test('missing binary reports OpenSpec not available', async () => {
  const $ = { process: { run: async () => { throw new Error('spawn openspec ENOENT') } } }
  const r = await loadCards($, false)
  expect(r.error).toContain('OpenSpec not available')
  expect(r.noRoot).toBe(false)
  expect(r.cards).toEqual([])
})

test('unparseable output is a clear error', async () => {
  const { $ } = fake(() => ({ exitCode: 0, stdout: 'oops', stderr: '' }))
  expect((await loadCards($, false)).error).toContain('not JSON')
})

test('other CLI errors are not no-root', async () => {
  const { $ } = fake(() => ({ exitCode: 1, stdout: '', stderr: 'boom' }))
  expect((await loadCards($, false)).noRoot).toBe(false)
})

test('runInit runs the fixed argv and resolves on success', async () => {
  const { $, calls } = fake(() => ({ exitCode: 0, stdout: 'done', stderr: '' }))
  await runInit($)
  expect(calls).toEqual([INIT_ARGV])
  expect(INIT_ARGV.join(' ')).toBe('openspec init --tools claude --scope project --no-animation')
})

test('runInit throws the command output on failure', async () => {
  const { $ } = fake(() => ({ exitCode: 2, stdout: ' out ', stderr: 'bad flag\n' }))
  let msg = ''
  try { await runInit($) } catch (e: any) { msg = e.message }
  expect(msg).toBe('out\nbad flag')
})
