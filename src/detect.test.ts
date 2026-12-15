import { expect, test } from 'claude-code/testing'
import { changeFromSkillText as s, changeFromSpawnPrompt as p } from './detect.ts'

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
  expect(p('Use openspec-apply-change for beta and add-auth', K)).toBeNull()
  expect(p('Apply beta now', K)).toBeNull()
  expect(p('Use openspec-apply-change please', K)).toBeNull()
})
