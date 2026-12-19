// pi entry point (loaded by jiti). The logic lives in board.ts so tests can load it without pi's packages.
import { readFile } from 'node:fs/promises'
import { getMarkdownTheme } from '@earendil-works/pi-coding-agent'
import { Markdown, matchesKey, truncateToWidth, visibleWidth } from '@earendil-works/pi-tui'
import { createExtension } from './board.ts'

export default createExtension({ meas: { vw: visibleWidth, trunc: (s, w) => truncateToWidth(s, w, '…') }, readFile: (p) => readFile(p, 'utf8'), tui: { Markdown, matchesKey: matchesKey as (d: string, k: string) => boolean, getMarkdownTheme } })
