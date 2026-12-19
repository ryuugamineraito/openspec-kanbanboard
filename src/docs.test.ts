import { expect, test } from 'claude-code/testing'
import { docTabs, insideRoot } from './docs.ts'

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
