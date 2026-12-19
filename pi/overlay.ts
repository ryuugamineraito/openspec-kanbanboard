import type { Tab } from '../src/docs.ts'
import { cut, type Card } from './format.ts'

export type Key = 'up' | 'down' | 'left' | 'right' | 'pageUp' | 'pageDown' | 'esc'
type Body = { text: string; error: boolean }
export type Detail = { name: string; tabs: Tab[]; sel: number; body: Body; fixed?: boolean }
export type Ctrl = {
  load(card: Pick<Card, 'name'> & Partial<Card>, keepLabel?: string): Promise<Detail> // tabs + selected file (or a fixed message)
  read(path: string): Promise<Body>
  md(text: string, width: number): string[]
  key(data: string): Key | null
  rows(): number
  render(): void
  close(): void
}

// Read-only document view of one change (opened by `/board <change>`): no key here changes a change.
export class BoardView {
  scroll = 0
  private mdKey = ''
  private mdLines: string[] = []
  constructor(private c: Ctrl, public detail: Detail) {}

  invalidate() {}

  // Poll tick: re-read the open document's tabs and file, keeping the tab.
  async refreshDetail() {
    const d = this.detail
    if (d.fixed) return
    const next = await this.c.load({ name: d.name }, d.tabs[d.sel]?.label)
    if (this.detail === d) this.detail = next
    this.c.render()
  }

  handleInput(data: string) {
    const k = this.c.key(data)
    if (!k) return
    const page = Math.max(1, this.c.rows() - 8)
    if (k === 'esc') return this.c.close()
    if (k === 'up') this.scroll = Math.max(0, this.scroll - 1)
    else if (k === 'down') this.scroll++
    else if (k === 'pageUp') this.scroll = Math.max(0, this.scroll - page)
    else if (k === 'pageDown') this.scroll += page
    else if (k === 'left' || k === 'right') void this.tab(this.detail.sel + (k === 'right' ? 1 : -1))
    this.c.render()
  }

  private async tab(i: number) {
    const d = this.detail
    if (!d.tabs[i]) return
    d.sel = i
    this.scroll = 0
    const body = await this.c.read(d.tabs[i].path)
    if (this.detail === d && d.sel === i) d.body = body
    this.c.render()
  }

  // Frames and pads every line: an overlay is drawn over the screen, so unpadded lines would show it through.
  render(width: number): string[] {
    const inner = Math.max(10, width - 4)
    const vis = (l: string) => l.replace(/\x1b\[[0-9;]*m|\x1b\]8;;[^\x07\x1b]*(\x07|\x1b\\)/g, '').length
    const body = this.body(inner)
    return [`┌${'─'.repeat(inner + 2)}┐`, ...body.map((l) => `│ ${l}${' '.repeat(Math.max(0, inner - vis(l)))} │`), `└${'─'.repeat(inner + 2)}┘`]
  }

  private body(width: number): string[] {
    const h = Math.max(5, this.c.rows() - 8)
    const w = Math.max(10, width)
    const d = this.detail
    const tabs = d.tabs.map((t, i) => (i === d.sel ? `[${t.label}]` : t.label)).join('  ')
    const head = [cut(d.name, w), cut(tabs, w), '']
    const foot = 'up/down scroll · left/right tab · esc close'
    const key = `${w}\0${d.body.text}`
    if (key !== this.mdKey) {
      this.mdKey = key
      this.mdLines = d.body.error || d.fixed || !d.tabs.length ? wrap(d.body.text, w) : this.c.md(d.body.text, w)
    }
    const hh = Math.max(3, h - head.length - 1)
    this.scroll = Math.min(this.scroll, Math.max(0, this.mdLines.length - hh))
    return [...head, ...this.mdLines.slice(this.scroll, this.scroll + hh), cut(foot, w)] // markdown lines are already width-fit (ANSI-aware)
  }
}

// Plain wrapped text: errors, messages, and the fallback when Markdown is unavailable.
export function wrap(text: string, w: number): string[] {
  return text.split('\n').flatMap((l) => (l.length <= w ? [l] : (l.match(new RegExp(`.{1,${w}}`, 'g')) ?? [l])))
}
