import { expect, test } from 'claude-code/testing'
import { docTabs, insideRoot, loadTabs, readDoc } from './docs.ts'

const R = '/w/openspec/changes/c'

test('insideRoot accepts files under the root and rejects everything else', () => {
  expect(insideRoot(R, `${R}/tasks.md`)).toBe(`${R}/tasks.md`)
  expect(insideRoot(R, `${R}/specs/a/../b/spec.md`)).toBe(`${R}/specs/b/spec.md`)
  expect(insideRoot(R + '/', `${R}/x.md`)).toBe(`${R}/x.md`)
  expect(insideRoot(R, `${R}/../other/tasks.md`)).toBeNull() // .. traversal
  expect(insideRoot(R, `${R}/specs/../../../../etc/passwd`)).toBeNull()
  expect(insideRoot(R, `${R}-old/tasks.md`)).toBeNull() // sibling with the same prefix
  expect(insideRoot(R, R)).toBeNull()
  expect(insideRoot(R, 'tasks.md')).toBeNull() // relative
  expect(insideRoot(R, '/etc/passwd')).toBeNull()
})

const status = (o: Record<string, string[]>, root = R) => ({
  changeRoot: root,
  artifactPaths: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { existingOutputPaths: v }])),
})

test('docTabs lists Tasks, Proposal, Design, then specs by folder name, only existing files', () => {
  const tabs = docTabs(status({ proposal: [`${R}/proposal.md`], design: [], tasks: [`${R}/tasks.md`], specs: [`${R}/specs/a/spec.md`, `${R}/specs/b/spec.md`] }))
  expect(tabs.map((t) => t.label)).toEqual(['Tasks', 'Proposal', 'a', 'b'])
  expect(docTabs(status({ proposal: [`${R}/proposal.md`] })).map((t) => t.label)).toEqual(['Proposal'])
})

test('docTabs drops paths outside the change root and tolerates missing fields', () => {
  const tabs = docTabs(status({ tasks: [`${R}/../x/tasks.md`], proposal: [`${R}-old/proposal.md`], specs: ['/etc/passwd', `${R}/specs/a/spec.md`] }))
  expect(tabs.map((t) => t.label)).toEqual(['a'])
  expect(docTabs({})).toEqual([])
  expect(docTabs({ changeRoot: R })).toEqual([])
})

test('loadTabs reads only paths inside the change root; readDoc turns a failed read into error text', async () => {
  const st = status({ tasks: [`${R}/tasks.md`, `${R}/../x/tasks.md`], proposal: [`${R}-old/proposal.md`], design: ['tasks.md'], specs: ['/etc/passwd', `${R}/specs/a/spec.md`] })
  const run = async () => ({ exitCode: 0, stdout: JSON.stringify(st), stderr: '' })
  const tabs = await loadTabs(run, 'c')
  expect(tabs.map((t) => t.path)).toEqual([`${R}/tasks.md`, `${R}/specs/a/spec.md`])
  const reads: string[] = []
  expect(await readDoc(async (p) => (reads.push(p), 'hi'), tabs[0].path)).toEqual({ text: 'hi', error: false })
  expect(reads).toEqual([`${R}/tasks.md`])
  const bad = await readDoc(async () => { throw new Error('ENOENT') }, '/p')
  expect(bad).toEqual({ text: 'Could not read /p: ENOENT', error: true })
})
