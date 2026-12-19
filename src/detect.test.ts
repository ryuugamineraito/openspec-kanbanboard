import { expect, test } from 'claude-code/testing'
import { changeFromInput, changeFromSkillText as s, changeFromSpawnPrompt as p, SKILLS } from './detect.ts'

const K = ['add-auth', 'add-auth-v2', 'beta']
test('skill text: final ARGUMENTS line only', () => {
  expect(s('body\nARGUMENTS: beta', K)).toBe('beta')
  expect(s('body\nARGUMENTS: beta\n', K)).toBe('beta')
  expect(s('body\nARGUMENTS: nope', K)).toBeNull()
  expect(s('body\nARGUMENTS:', K)).toBeNull()
  expect(s('body without arguments', K)).toBeNull()
  expect(s('example: beta\nARGUMENTS: x\nmore beta text', K)).toBeNull()
  expect(s('ARGUMENTS: add-auth\nlater text', K)).toBeNull()
  expect(s('x\nARGUMENTS: add-auth', K)).toBe('add-auth')
})
test('spawn prompt: skill plus one whole-token name', () => {
  expect(p('Use openspec-apply-change on `beta`.', K)).toBe('beta')
  expect(p('Use openspec-apply-change for add-auth-v2', K)).toBe('add-auth-v2')
  expect(p('Use openspec-apply-change for add-auth.', K)).toBe('add-auth')
  expect(p('Use openspec-apply-change for add-auth-v3', K)).toBeNull()
  expect(p('Use openspec-apply-change for beta and add-auth', K)).toBe('beta')
  expect(p('Apply beta now', K)).toBeNull()
  expect(p('Use openspec-apply-change please', K)).toBeNull()
})

// Anonymized from real prompts: two changes named, the skill name sits next to the target.
const TWO = ['foster-dogs', 'ui-redesign']
const REAL =
  'Implement the OpenSpec change `foster-dogs` fully using the openspec-apply-change skill (Skill tool, args `foster-dogs`). ' +
  'Another agent is working IN PARALLEL on the `ui-redesign` foundation group; do not touch its files.'
test('spawn prompt: two names, the one nearest the skill name wins', () => {
  expect(p(REAL, TWO)).toBe('foster-dogs')
  expect(p('Another agent handles `ui-redesign`. ' + 'x'.repeat(300) + ' Use the openspec-apply-change skill with args `foster-dogs`.', TWO)).toBe('foster-dogs')
  expect(p('openspec-apply-change on `foster-dogs`' + ' '.repeat(100) + '`ui-redesign` too', TWO)).toBe('foster-dogs')
})
test('spawn prompt: equal distance is a tie, a non-change is ignored', () => {
  expect(p('beta' + ' '.repeat(18) + 'openspec-apply-change zeta', ['beta', 'zeta'])).toBeNull()
  expect(p('openspec-apply-change for `docs-site`, parallel to `ui-redesign`', TWO)).toBe('ui-redesign')
  expect(p('openspec-apply-change for `docs-site`', TWO)).toBeNull()
  expect(p('Another agent handles `ui-redesign`. Use openspec-apply-change for `docs-site`', TWO)).toBe('ui-redesign') // known limit: the nearest known name wins
})

test('changeFromInput takes the final token of an openspec skill command', () => {
  const names = ['x', 'x-2']
  expect(changeFromInput('/skill:openspec-apply-change x', names)).toEqual({ skill: 'openspec-apply-change', change: 'x' })
  expect(changeFromInput('/skill:openspec-archive-change  x-2  ', names)?.change).toBe('x-2')
  for (const s of SKILLS) expect(changeFromInput(`/skill:${s} x`, names)?.skill).toBe(s)
  expect(changeFromInput('/skill:openspec-apply-change nope', names)).toBeNull()
  expect(changeFromInput('/skill:openspec-apply-change', names)).toBeNull()
  expect(changeFromInput('/skill:other x', names)).toBeNull()
  expect(changeFromInput('please run /skill:openspec-apply-change x', names)).toBeNull()
})
