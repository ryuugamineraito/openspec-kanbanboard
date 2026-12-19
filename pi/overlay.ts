import type { Tab } from '../src/docs.ts'
import { boardLines, cut, ordered, type Card, type View } from './format.ts'

export type Key = 'up' | 'down' | 'left' | 'right' | 'pageUp' | 'pageDown' | 'enter' | 'esc' | 'a'
type Body = { text: string; error: boolean }
export type Detail = { name: string; tabs: Tab[]; sel: number; body: Body; fixed?: boolean }
export type Ctrl = {
  view(): View
  showAll(): boolean
  toggleArchived(): void
  load(card: Pick<Card, 'name'> & Partial<Card>, keepLabel?: string): Promise<Detail> // tabs + selected file (or a fixed message)
  read(path: string): Promise<Body>
  md(text: string, width: number): string[]
  key(data: string): Key | null
  rows(): number
  render(): void
  close(): void
}

// Read-only board: no key here changes a change.
export class BoardView {
  sel = 0
  detail: Detail | null = null
  scroll = 0
  private mdKey = ''
  private mdLines: string[] = []
  constructor(private c: Ctrl) {}

  invalidate() {}

  // Poll tick: re-read the open document's tabs and file, keeping the tab.
  async refreshDetail() {
    const d = this.detail
    if (!d || d.fixed) return
    const next = await this.c.load({ name: d.name }, d.tabs[d.sel]?.label)
    if (this.detail === d) this.detail = next
    this.c.render()
  }

  handleInput(data: string) {
    const k = this.c.key(data)
    if (!k) return
    const n = ordered(this.c.view()).length
    const page = Math.max(1, this.c.rows() - 8)
    if (!this.detail) {
      if (k === 'esc') this.c.close()
      else if (k === 'up') this.sel = Math.max(0, this.sel - 1)
      else if (k === 'down') this.sel = Math.min(Math.max(0, n - 1), this.sel + 1)
      else if (k === 'a') this.c.toggleArchived()
      else if (k === 'enter') {
        const card = ordered(this.c.view())[this.sel]?.card
        if (card) void this.open(card)
      }
    } else if (k === 'esc') this.detail = null
    else if (k === 'up') this.scroll = Math.max(0, this.scroll - 1)
    else if (k === 'down') this.scroll++
    else if (k === 'pageUp') this.scroll = Math.max(0, this.scroll - page)
    else if (k === 'pageDown') this.scroll += page
    else if (k === 'left' || k === 'right') void this.tab(this.detail.sel + (k === 'right' ? 1 : -1))
    this.c.render()
  }

  private async open(card: Card) {
    this.scroll = 0
    const d: Detail = { name: card.name, tabs: [], sel: 0, body: { text: 'Loading...', error: false } }
    this.detail = d
    this.c.render()
    const loaded = await this.c.load(card)
    if (this.detail === d) this.detail = loaded
    this.c.render()
  }

  private async tab(i: number) {
    const d = this.detail
    if (!d?.tabs[i]) return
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
    if (!d) {
      const n = ordered(this.c.view()).length
      this.sel = Math.min(this.sel, Math.max(0, n - 1))
      const { lines, selLine } = boardLines(this.c.view(), this.sel, this.c.showAll(), w)
      const top = Math.max(0, Math.min(selLine - Math.floor(h / 2), lines.length - h))
      return ['OpenSpec board', ...lines.slice(top, top + h)].map((l) => cut(l, w))
    }
    const tabs = d.tabs.map((t, i) => (i === d.sel ? `[${t.label}]` : t.label)).join('  ')
    const head = [cut(d.name, w), cut(tabs, w), '']
    const foot = 'up/down scroll · left/right tab · esc back'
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
