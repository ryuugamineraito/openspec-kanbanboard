// pi entry point (loaded by jiti). The logic lives in board.ts so tests can load it without pi's packages.
import { readFile } from 'node:fs/promises'
import { getMarkdownTheme } from '@earendil-works/pi-coding-agent'
import { Markdown, matchesKey } from '@earendil-works/pi-tui'
import { createExtension } from './board.ts'

export default createExtension({ readFile: (p) => readFile(p, 'utf8'), tui: { Markdown, matchesKey: matchesKey as (d: string, k: string) => boolean, getMarkdownTheme } })
