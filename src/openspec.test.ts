import { expect, test } from 'claude-code/testing'
import { loadCards } from './openspec.ts'

const ok = (o: unknown) => ({ exitCode: 0, stdout: JSON.stringify(o), stderr: '' })
const status = (schemaName: string) => ({ schemaName, artifacts: [{ id: 'proposal', status: 'done', requires: [] }] })

function fake(handler: (argv: string[]) => any) {
  const calls: string[][] = []
  return { calls, $: async (argv: string[]) => (calls.push(argv), handler(argv)) }
}

test('parses list and status fields, change name is one argv element', async () => {
  const { $, calls } = fake((argv) =>
    argv.includes('--archived') ? ok({ changes: [] })
    : argv[1] === 'list'
      ? ok({ changes: [{ name: 'a b', completedTasks: 2, totalTasks: 5, status: 'in-progress' }] })
      : ok(status('spec-driven')),
  )
  const r = await loadCards($, false)
  expect(r.error).toBe(null)
  expect(r.cards).toEqual([
    { name: 'a b', archived: false, schemaName: 'spec-driven', artifacts: [{ id: 'proposal', status: 'done' }], completedTasks: 2, totalTasks: 5 },
  ])
  expect(calls).toEqual([['openspec', 'list', '--json'], ['openspec', 'status', '--change', 'a b', '--json'], ['openspec', 'list', '--archived', '--json']])
})

test('archived: 5 newest by default (names or objects), all when asked', async () => {
  const names = Array.from({ length: 7 }, (_, i) => `2026-12-0${i + 1}-x${i}`)
  const h = (argv: string[]) => (argv.includes('--archived') ? ok({ changes: names.map((n, i) => (i % 2 ? n : { name: n })) }) : ok({ changes: [] }))
  const recent = await loadCards(fake(h).$, false)
  expect(recent.cards.map((c) => [c.name, c.archived])).toEqual(names.slice(2).reverse().map((n) => [n, true]))
  expect((await loadCards(fake(h).$, true)).cards.map((c) => c.name)).toEqual([...names].reverse())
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
  const $ = async () => { throw new Error('spawn openspec ENOENT') }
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

test('a change name with shell characters is one argv element', async () => {
  const { $, calls } = fake((argv) => (argv.includes('--archived') ? ok({ changes: [] }) : argv[1] === 'list' ? ok({ changes: [{ name: 'a; rm -rf $HOME `x`' }] }) : ok(status('spec-driven'))))
  await loadCards($, false)
  expect(calls[1]).toEqual(['openspec', 'status', '--change', 'a; rm -rf $HOME `x`', '--json'])
})
