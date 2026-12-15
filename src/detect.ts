// Pure helpers: which change does an apply started in conversation target? Never guess.
export function changeFromSkillText(text: string, knownNames: string[]): string | null {
  const last = text.trimEnd().split('\n').pop() ?? ''
  const m = /^ARGUMENTS:(.*)$/.exec(last.trim())
  const name = m?.[1].trim()
  return name && knownNames.includes(name) ? name : null
}

export function changeFromSpawnPrompt(prompt: string, knownNames: string[]): string | null {
  if (!prompt.includes('openspec-apply-change')) return null
  const hits = knownNames.filter((n) => {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![A-Za-z0-9_-])${esc}(?![A-Za-z0-9_-])`).test(prompt)
  })
  return hits.length === 1 ? hits[0] : null
}
