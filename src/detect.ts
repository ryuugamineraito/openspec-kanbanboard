// Pure helpers: which change does an apply started in conversation target? Never guess.
export function changeFromSkillText(text: string, knownNames: string[]): string | null {
  const last = text.trimEnd().split('\n').pop() ?? ''
  const m = /^ARGUMENTS:(.*)$/.exec(last.trim())
  const name = m?.[1]?.trim()
  return name && knownNames.includes(name) ? name : null
}

// Several names may appear (parallel work is mentioned): the target is the one nearest the apply skill's name.
export function changeFromSpawnPrompt(prompt: string, knownNames: string[]): string | null {
  const at = prompt.indexOf('openspec-apply-change')
  if (at < 0) return null
  const dist = (n: string) => {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?<![A-Za-z0-9_-])${esc}(?![A-Za-z0-9_-])`, 'g')
    return Math.min(...[...prompt.matchAll(re)].map((m) => Math.abs(m.index! - at)))
  }
  const hits = knownNames.map((n) => [n, dist(n)] as const).filter(([, d]) => d !== Infinity).sort((a, b) => a[1] - b[1])
  const [first, second] = hits
  return first && (!second || first[1] < second[1]) ? first[0] : null
}

export const SKILLS = ['openspec-apply-change', 'openspec-propose', 'openspec-update-change', 'openspec-sync-specs', 'openspec-archive-change']

// pi: a typed `/skill:<openspec skill> ... <change>` line. The final token is the change; it must be known.
export function changeFromInput(text: string, knownNames: string[]): { skill: string; change: string } | null {
  const [, skill, rest] = /^\/skill:(\S+)(?:\s+(.*))?$/s.exec(text.trim()) ?? []
  if (!skill || !SKILLS.includes(skill) || !rest) return null
  const change = rest.trim().split(/\s+/).pop()!
  return knownNames.includes(change) ? { skill, change } : null
}
