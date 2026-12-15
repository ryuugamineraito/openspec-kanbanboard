import type { Column } from './columns.ts'

export type Executor = 'main' | 'subagent'
export type Phase = 'Propose' | 'Ready to apply' | 'Apply' | 'Review' | 'Done'

// The phase action a card in this column offers (Review also offers Approve in the UI); none for Archived and unsupported.
export const PHASES: Record<Phase, string> = {
  Propose: 'Complete proposal',
  'Ready to apply': 'Apply',
  Apply: 'Continue apply',
  Review: 'Request changes',
  Done: 'Sync & archive',
}
export const phaseFor = (column: Column): Phase | null => (column in PHASES ? (column as Phase) : null)

const WORK: Record<Phase, (c: string, feedback: string) => string> = {
  Propose: (c) =>
    `Complete the missing planning artifacts (proposal, specs, design, tasks) of OpenSpec change \`${c}\` using the openspec-propose skill, or the openspec-update-change skill if some artifacts already exist.`,
  'Ready to apply': (c) => `Implement OpenSpec change \`${c}\` using the openspec-apply-change skill.`,
  Apply: (c) => `Continue implementing OpenSpec change \`${c}\` using the openspec-apply-change skill.`,
  Review: (c, f) =>
    `Reviewer feedback on OpenSpec change \`${c}\`:\n${f}\n\nFIRST, before changing any code (even for a small fix), use the openspec-update-change skill to add this feedback as new unchecked tasks in the change's tasks file (and update its specs or design if the feedback changes requirements). Then apply them using the openspec-apply-change skill: do each task and tick it as finished in the tasks file. The board tracks progress only through the tasks file, so work not recorded there as tasks will not show.`,
  Done: (c) =>
    `Sync the delta specs of OpenSpec change \`${c}\` using the openspec-sync-specs skill, then archive it using the openspec-archive-change skill.`,
}

export function dispatchText(a: { change: string; phase: Phase; executor: Executor; feedback?: string }): string {
  const who =
    a.executor === 'subagent'
      ? 'A subagent must do this work: delegate it to a subagent with the Agent tool and do not do it yourself in this session.'
      : 'Do this work yourself in this session (main agent), without delegating to a subagent.'
  return WORK[a.phase](a.change, (a.feedback ?? '').trim()) + '\n\n' + who
}
