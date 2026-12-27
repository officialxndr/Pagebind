// A table that can be used like a spreadsheet: arrow keys go from cell to cell, and cells can be copied to and pasted from other apps.
import type { Page, Prop, Space, View } from './space'
import { byStage, COMPUTED, defaults, guessStage, isDay, newOption, plain, readEmail, readNumber, readPhone, readWhen, sortsOf, valueOf } from './values'
import { titleOf, toast } from './ui'

/** Rows and cells of copied text. A cell with tabs, lines or quotes in it comes in quotes. */
export function readCells(t: string): string[][] {
  const out: string[][] = [[]]; let c = '', q = false, start = true; t = t.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  for (let i = 0; i < t.length; i++) {
    const x = t[i]
    if (q) { if (x !== '"') c += x; else if (t[i + 1] === '"') { c += '"'; i++ } else q = false }
    else if (x === '"' && start && /"(\t|\n|$)/.test(t.slice(i + 1))) { q = true; start = false }
    else if (x === '\t' || x === '\n') { out.at(-1)!.push(c); c = ''; start = true; if (x === '\n') out.push([]) }
    else { c += x; start = false }
  }
  out.at(-1)!.push(c); return out
}
const quote = (t: string) => /[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
export const writeCells = (space: Space, rows: Page[], props: Prop[]) => rows.map(r => [titleOf(r), ...props.map(p => p.type === 'checkbox' ? valueOf(space.snap, r, p) ? 'Yes' : 'No' : plain(space.snap, p, valueOf(space.snap, r, p)))].map(quote).join('\t')).join('\n')

/** Put copied cells into a table, starting at one cell. Rows are added where there are too few. */
export function pasteCells(space: Space, db: Page, view: View, rows: Page[], props: Prop[], at: { row: string; col: number }, cells: string[][]) {
  const from = rows.findIndex(r => r.id === at.row); if (from < 0) return
  const was: [string, string, any][] = [], made: string[] = [], opts = new Map(props.map(p => [p.id, [...(p.options ?? [])]])); let odd = 0
  const read = (p: Prop, t: string): any => {
    const l = opts.get(p.id)!, one = (n: string) => { let o = l.find(o => o.name.toLowerCase() === n.toLowerCase()); if (!o) l.push(o = { ...newOption(n, l.length), ...(p.type === 'status' && { group: guessStage(n) }) }); return o.id }, parts = t.split(/[,;\n]/).map(x => x.trim()).filter(Boolean)
    switch (p.type) {
      case 'number': return readNumber(t); case 'date': { const d = t.replace(/ → /, '/'); return isDay(d) ? d : readWhen(t) } case 'email': return readEmail(t); case 'phone': return readPhone(t)
      case 'checkbox': return /^(yes|true|done|x|1|✓|checked)$/i.test(t) || undefined
      case 'select': case 'status': return one(t); case 'multi': return [...new Set(parts.map(one))]
      case 'person': return Object.values(space.snap.people).find(x => x.name.toLowerCase() === t.toLowerCase())?.id
      case 'relation': { const ids = parts.flatMap(n => Object.values(space.snap.pages).find(x => x.parent === p.to && x.kind === 'row' && !x.trashed && x.title.toLowerCase() === n.toLowerCase())?.id ?? []); return ids.length ? p.one ? ids.slice(0, 1) : ids : undefined }
      case 'files': return undefined; case 'place': return { name: t }
      default: return t
    }
  }
  space.quiet++
  try {
    const ids = rows.slice(from).map(r => r.id); while (ids.length < cells.length) { const id = space.add({ parent: db.id, kind: 'row', props: defaults(space.snap, db, view.filters) }); made.push(id); ids.push(id) }
    const plan: [string, Prop | null, any][] = []
    cells.forEach((line, i) => line.forEach((raw, j) => {
      const c = at.col + j, t = raw.trim(), p = c ? props[c - 1] : null; if (p === undefined || p && (COMPUTED.includes(p.type) || p.type === 'button')) return
      if (!p) return plan.push([ids[i], null, t]); const v = t ? read(p, t) : undefined; if (t && v === undefined && p.type !== 'checkbox') { odd++; return } plan.push([ids[i], p, v])
    }))
    space.edit(() => {
      for (const p of props) { const l = opts.get(p.id)!; if (l.length !== (p.options?.length ?? 0)) space.setSchema(db.id, { ...p, options: p.type === 'status' ? byStage(l) : l }) }
      for (const [id, p, v] of plan) { const r = space.snap.pages[id]; was.push([id, p?.id ?? '', p ? valueOf(space.snap, r, p) : r?.title]); if (p) space.setProp(id, p.id, v); else space.set(id, { title: v }) }
    })
  } finally { space.quiet-- }
  const n = cells.length; toast(`${n} ${n === 1 ? 'row' : 'rows'} pasted.${odd ? ` ${odd} ${odd === 1 ? 'value did' : 'values did'} not fit and ${odd === 1 ? 'was' : 'were'} left out.` : ''}${made.length && (view.filters?.length || sortsOf(view).length) ? ' New rows may be sorted or filtered elsewhere.' : ''}`, { label: 'Undo', run: () => space.edit(() => { for (const [id, p, v] of was) if (!made.includes(id)) { if (p) space.setProp(id, p, v); else space.set(id, { title: v ?? '' }) } made.forEach(id => space.erase(id)) }) })
}

const REACH = 'input:not([type=hidden]):not(:disabled),textarea,button.cell,a,button.btn'
/** Arrow keys go to the cell beside, once the pointer in the text is at its edge. */
export function arrows(e: React.KeyboardEvent<HTMLElement>) {
  const el = e.target as HTMLInputElement, d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]; if (!d || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !e.currentTarget.contains(el)) return
  const td = el.closest('td'), tr = td?.closest<HTMLElement>('tr[data-row]'); if (!td || !tr || el.closest('.row-handle')) return
  const text = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' && !['date', 'time', 'checkbox'].includes(el.type); if (['date', 'time'].includes(el.type)) return // these use the keys themselves
  if (text) { const a = el.selectionStart ?? 0, b = el.selectionEnd ?? 0, whole = a === 0 && b === el.value.length, first = !el.value.slice(0, a).includes('\n'), last = !el.value.slice(b).includes('\n'); if (d[1] && !whole && (a !== b || (d[1] < 0 ? a > 0 : b < el.value.length)) || d[0] && !(d[0] < 0 ? first : last)) return }
  let to: Element | null = null
  if (d[0]) { const all = [...e.currentTarget.querySelectorAll('tr[data-row]')]; to = all[all.indexOf(tr) + d[0]]?.children[[...tr.children].indexOf(td)] ?? null } else for (let x: Element | null = td; !to && (x = d[1] > 0 ? x.nextElementSibling : x.previousElementSibling); ) if (x.querySelector(REACH)) to = x
  const next = to?.querySelector<HTMLInputElement>(to.classList.contains('name') ? 'input,textarea' : REACH); if (!next) return
  e.preventDefault(); next.focus(); if (next.tagName === 'INPUT' && next.type !== 'checkbox' && !['date', 'time'].includes(next.type) || next.tagName === 'TEXTAREA') next.select()
}
