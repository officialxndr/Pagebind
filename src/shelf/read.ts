// Reads the ready-made templates, which are written in a short form of their own. How to write one is in docs/templates.md.
import type { PropType, ViewType } from '../space'

export interface Col { name: string; type: PropType; options?: string[]; format?: string; time?: boolean; range?: boolean; formula?: string; /** Relation: the database it points to, and whether that one shows how far along it is. */ to?: string; done?: boolean }
export interface Look { name: string; type: ViewType; args: string[]; chart?: 'bar' | 'line' | 'share'; avg?: boolean; /** Charts: one bar for each item. */ each?: boolean; sort?: { name: string; desc: boolean }; where?: { name: string; op: 'is' | 'not' | 'more' | 'less'; value: string } }
export interface Table { icon: string; title: string; cols: Col[]; views: Look[]; rows: { icon: string; title: string; values: Record<string, any> }[]; /** What each new item starts with. */ body: string }
export interface Entry { icon: string; name: string; about: string; cover: string; /** One database, or a page of text with databases in it. */ parts: (string | Table)[]; page: boolean }

const WORDS: Record<string, Partial<Col>> = { text: {}, number: { type: 'number' }, plain: { type: 'number', format: 'plain' }, percent: { type: 'number', format: 'percent' }, bar: { type: 'number', format: 'bar' }, stars: { type: 'number', format: 'stars' }, date: { type: 'date' }, time: { type: 'date', time: true }, dates: { type: 'date', range: true }, check: { type: 'checkbox' }, url: { type: 'url' }, email: { type: 'email' }, phone: { type: 'phone' }, place: { type: 'place' }, person: { type: 'person' }, files: { type: 'files' } }
const list = (s: string, by: string) => s.split(by).map(x => x.trim()).filter(Boolean)
const face = /^(\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Regional_Indicator}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]*|\p{Regional_Indicator}{2})\s+/u
const split = (s: string): [string, string] => { const m = face.exec(s); return m ? [m[1], s.slice(m[0].length).trim()] : ['', s.trim()] }

export function column(s: string): Col {
  let m
  const typed = (t: string): Col => { const w = /^(.+) (\w+)$/.exec(t); return w && Object.hasOwn(WORDS, w[2]) ? { name: w[1], type: 'text', ...WORDS[w[2]] } : { name: t, type: 'text' } }
  if ((m = /^(.+?) = (.+)$/.exec(s))) { const c = typed(m[1]); return { name: c.name, type: 'formula', format: c.format, formula: m[2] } }
  if ((m = /^(.+?) >(%?) (.+)$/.exec(s))) return { name: m[1], type: 'relation', to: m[3], done: !!m[2] }
  if ((m = /^(.+?)([!+]?): (.+)$/.exec(s))) return { name: m[1], type: m[2] === '!' ? 'status' : m[2] ? 'multi' : 'select', options: list(m[3], ',') }
  return typed(s)
}
const low = (s: string) => /^[A-Z][A-Z]/.test(s) ? s : s[0].toLowerCase() + s.slice(1)
export function look(s: string, cols: Col[]): Look {
  const m = /^(?:([^:]+): )?(\w+)(?: (.+))?$/.exec(s); if (!m) throw new Error('Not a view: ' + s)
  const [, name, kind, rest = ''] = m, args = list(rest, ' / '), on = args[0] ?? ''
  const of = args[1] ? `${args[1]} by ${low(on)}` : `By ${low(on || 'x')}`
  if (kind === 'table') {
    const v: Look = { name: name ?? 'All', type: 'table', args: [] }; let t = rest, w
    if ((w = /^(.*?) ?where (.+?) (=|not|<|>) (.+)$/.exec(t))) { t = w[1]; v.where = { name: w[2], op: ({ '=': 'is', not: 'not', '<': 'less', '>': 'more' } as const)[w[3] as '=']!, value: w[4] } }
    if ((w = /^(by|last) (.+)$/.exec(t))) v.sort = { name: w[2], desc: w[1] === 'last' }; else if (t) throw new Error('Not a view: ' + s)
    return v
  }
  if (kind === 'bar' && !args[1] && ['number', 'formula'].includes(cols.find(c => c.name === on)?.type ?? '')) return { name: name ?? on + ' compared', type: 'chart', args, chart: 'bar', each: true }
  if (kind === 'bar' || kind === 'line' || kind === 'share' || kind === 'avg') return { name: name ?? (kind === 'line' && args[1] ? `${args[1]} over time` : kind === 'avg' ? 'Average ' + low(of) : args[1] ? of : 'How many ' + low(of)), type: 'chart', args, chart: kind === 'avg' ? 'bar' : kind, avg: kind === 'avg' || kind === 'line' }
  const N: Record<string, [string, ViewType]> = { board: [cols.find(c => c.name === on)?.type === 'status' ? 'Board' : of, 'board'], gallery: ['Gallery', 'gallery'], list: ['List', 'list'], calendar: ['Calendar', 'calendar'], timeline: ['Timeline', 'timeline'], map: ['Map', 'map'], form: ['Add one', 'form'], dash: ['Overview', 'dashboard'] }
  if (!N[kind]) throw new Error('Not a view: ' + s)
  return { name: name ?? N[kind][0], type: N[kind][1], args }
}
/** One cell. Dates are written as days from today, so that examples are never old. */
function value(c: Col, s: string): any {
  if (!s) return undefined
  if (c.options) { const l = c.type === 'multi' ? list(s, '+') : [s]; for (const x of l) if (!c.options.includes(x)) throw new Error(`${c.name} has no “${x}”`); return c.type === 'multi' ? l : s }
  if (c.type === 'checkbox') { if (s !== 'y' && s !== 'n') throw new Error(`${c.name} is y or n, not “${s}”`); return s === 'y' }
  if (c.type === 'number') { if (Number.isNaN(+s)) throw new Error(`${c.name}: “${s}” is not a number`); return +s }
  if (c.type === 'date') { if (!/^-?\d+(\.\.-?\d+| \d\d:\d\d)?$/.test(s)) throw new Error(`${c.name}: “${s}” is not a day`); return { day: s } }
  if (c.type === 'files' || c.type === 'person' || c.type === 'url' && !/^https:/.test(s) || c.type === 'email' && !/@example\.com$/.test(s) || c.type === 'phone') throw new Error(`${c.name} cannot be “${s}” in an example`)
  if (c.type === 'place') { const m = /^(.+?)@(-?[\d.]+),(-?[\d.]+)$/.exec(s); return m ? { name: m[1], lat: +m[2], lng: +m[3] } : { name: s } }
  return s
}
function table(head: string, lines: string[]): Table {
  const [icon, title] = split(head), t: Table = { icon, title, cols: [], views: [], rows: [], body: '' }
  for (const l of lines) {
    const k = l[0], rest = l.slice(1).trim(); if (l[1] !== ' ') throw new Error('Not a line of a database: ' + l)
    if (k === '+') t.cols.push(...list(rest, ';').map(column))
    else if (k === '>') { t.views = list(rest, ';').map(v => look(v, t.cols)); if (!t.views.some(v => v.type === 'table')) t.views.push(look('table', t.cols)) }
    else if (k === '-') { const [name, ...v] = rest.split(';').map(x => x.trim()), into = t.cols.filter(c => c.type !== 'formula'), [icon, title] = split(name); if (v.length > into.length) throw new Error('Too many values: ' + l); t.rows.push({ icon, title, values: Object.fromEntries(v.map((x, i) => [into[i].name, value(into[i], x)]).filter(([, x]) => x !== undefined)) }) }
    else if (k === '~') t.body = markdown(rest.split(' | '))
    else throw new Error('Not a line of a database: ' + l)
  }
  const has = (n: string) => { if (!t.cols.some(c => c.name === n)) throw new Error(`There is no property “${n}”`) }
  for (const v of t.views) { v.args.forEach(has); if (v.sort) has(v.sort.name); if (v.where) has(v.where.name) }
  for (const c of t.cols) for (const m of c.formula?.matchAll(/\{([^}]+)\}/g) ?? []) has(m[1])
  return t
}
/** The short form of a page's text, as Markdown. Every line is a paragraph of its own, unless it carries on a list or a table. */
export function markdown(lines: string[]) {
  let fence = false
  const kind = (l: string) => /^\s*([-*] |-$|\d+\. )/.test(l) ? 'list' : l[0] === '|' ? 'table' : l.startsWith('>') ? 'quote' : ''
  const out = lines.map(l => { const code = fence; if (l.startsWith('```')) fence = !fence; return { code, text: code || fence ? l : l.replace(/^(\s*)\[\](?: |$)/, '$1- [ ] ').replace(/^(\s*)-$/, '$1- ').replace(/^!! (.+)$/, '<aside>$1</aside>').replace(/^\?\? (.+?) ::(?: (.*))?$/, (_, q, a = '') => `<details><summary>${q}</summary>\n\n${a}\n</details>`).replace(/^<<$/, '<columns>\n<column>').replace(/^\|\|$/, '<column>').replace(/^>>$/, '</columns>') } })
  return out.reduce((a, l, i) => a + (i ? l.code || kind(l.text) && kind(l.text) === kind(out[i - 1].text) ? '\n' : '\n\n' : '') + l.text, '')
}
export function read(text: string): Entry[] {
  return text.replace(/\r/g, '').split(/^# /m).slice(1).map(part => {
    const [head, ...lines] = part.trimEnd().split('\n'), m = /^(.+?) \| (.+?)(?: \[(\w+)\])?$/.exec(head); if (!m) throw new Error('Not a heading: ' + head)
    const [icon, name] = split(m[1]), e: Entry = { icon, name, about: m[2], cover: m[3] ?? '', parts: [], page: lines[0]?.[0] !== '+' }
    try {
      if (!e.page) { e.parts.push(table(`${icon} ${name}`, lines.filter(Boolean))); return e }
      let text: string[] = []; const put = () => { if (text.some(Boolean)) e.parts.push(markdown(text)); text = [] }
      for (let i = 0; i < lines.length; i++) if (lines[i].startsWith('@ ')) { put(); const from = ++i; while (lines[i]) i++; e.parts.push(table(lines[from - 1].slice(2), lines.slice(from, i))) } else if (lines[i]) text.push(lines[i])
      put(); return e
    } catch (x: any) { throw new Error(`${name}: ${x.message}`) }
  })
}
