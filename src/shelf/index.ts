// The ready-made templates: which there are, and how to make one. Only brought in when someone opens them.
import { COLORS, type Option, type Prop, type Space, type View } from '../space'
import { newId } from '../config'
import { addDays, iso, staged, statusProp } from '../values'
import { relate } from '../cells'
import { read, type Entry, type Table } from './read'

export type { Entry }

const FILES = import.meta.glob<string>('./*.txt', { query: '?raw', import: 'default', eager: true })
export interface Shelf { name: string; entries: Entry[] }
/** In the order of the names of the files. The first line of each is the name of its shelf. */
export const SHELVES: Shelf[] = Object.keys(FILES).sort().map(k => ({ name: FILES[k].slice(0, FILES[k].search(/\r?\n/)), entries: read(FILES[k]) }))

const when = (s: string) => { const d = (n: string) => addDays(iso(), +n), [a, b] = s.split('..'); return b ? `${d(a)}/${d(b)}` : a.includes(' ') ? `${d(a.split(' ')[0])}T${a.split(' ')[1]}` : d(a) }
function build(space: Space, parent: string | null, t: Table, made: Map<string, { db: string; rows: Map<string, string> }>) {
  const id: Record<string, string> = Object.fromEntries(t.cols.map(c => [c.name, newId()])), db = newId()
  const schema = Object.fromEntries(t.cols.map((c, i): [string, Prop] => [id[c.name], { id: id[c.name], name: c.name, type: c.type, order: i + 1, ...(c.format && { format: c.format }), ...(c.time && { time: true }), ...(c.range && { range: true }), ...(c.formula && { formula: c.formula.replace(/\{([^}]+)\}/g, (_, n) => `{${id[n]}}`) }), ...(c.type === 'relation' && { one: true }),
    ...(c.options && { options: (c.type === 'status' ? staged : (l: Option[]) => l)(c.options.map((name, j) => ({ id: newId(), name, color: c.type === 'status' ? j === c.options!.length - 1 ? 'green' : ['gray', 'amber', 'blue', 'purple', 'teal', 'pink'][j % 6] : COLORS[(j + i + 1) % COLORS.length] }))) }) }]))
  const pick = (n: string, v: any) => { const p = schema[id[n]], of = (x: string) => p.options!.find(o => o.name === x)!.id; return p.options ? Array.isArray(v) ? v.map(of) : of(v) : v?.day ? when(v.day) : v }
  const views = Object.fromEntries(t.views.map((v, i): [string, View] => {
    const k = newId(), [a, b] = v.args.map(n => id[n]), by = schema[a]?.type === 'date' ? 'month' as const : undefined, w = v.where, line = v.chart === 'line'
    return [k, { id: k, name: v.name, type: v.type, order: i + 1, ...(v.sort && { sort: { prop: id[v.sort.name], desc: v.sort.desc } }), ...(w && { filters: [{ prop: id[w.name], op: w.op, value: schema[id[w.name]].options ? pick(w.name, w.value) : w.value }] }),
      ...(v.type === 'board' && { group: a }), ...(v.type === 'calendar' && { date: a }), ...(v.type === 'timeline' && { date: a, end: b, zoom: 'week' as const, push: true }), ...(v.type === 'map' && { place: a }), ...(v.type === 'gallery' && !t.cols.some(c => c.type === 'files') && !t.body && { card: 'none' }),
      ...(v.type === 'chart' && { chart: v.each ? { kind: 'bar' as const, y: a, calc: 'sum' as const } : { kind: v.chart!, x: a, y: b, calc: b ? v.avg ? 'avg' as const : 'sum' as const : 'count' as const, by: by && (/^(Day|Night of|When)$/.test(v.args[0]) ? 'day' as const : line ? 'week' as const : by) } }),
      ...(v.type === 'dashboard' && { widgets: [{ id: newId(), kind: 'number' as const, title: 'How many', db, calc: 'count' as const }, ...(b ? [{ id: newId(), kind: 'number' as const, title: t.cols.find(c => id[c.name] === b)!.name + ', in all', db, calc: 'sum' as const, of: b }] : []), { id: newId(), kind: 'chart' as const, title: `${v.args[1] ?? 'How many'} by ${v.args[0].toLowerCase()}`, db, wide: true, chart: { kind: 'bar' as const, x: a, y: b, calc: b ? 'sum' as const : 'count' as const, by } }] }) }]
  }))
  space.add({ parent, kind: 'db', title: t.title, icon: t.icon, schema, views }, db)
  const rows = new Map(t.rows.map(r => [r.title, space.add({ parent: db, kind: 'row', title: r.title, icon: r.icon, props: Object.fromEntries(Object.entries(r.values).filter(([n]) => schema[id[n]].type !== 'relation').map(([n, v]) => [id[n], pick(n, v)])) })]))
  for (const c of t.cols) if (c.type === 'relation') {
    const to = made.get(c.to!); if (!to) throw new Error(`There is no “${c.to}” to link to.`)
    relate(space, space.snap.pages[db], schema[id[c.name]], to.db, t.title)
    for (const r of t.rows) if (r.values[c.name]) space.setProp(rows.get(r.title)!, id[c.name], [to.rows.get(r.values[c.name])!])
    if (c.done && statusProp(space.snap.pages[db])) { const k = newId(); space.setSchema(to.db, { id: k, name: 'Progress', type: 'rollup', via: space.snap.pages[db].schema[id[c.name]].pair!, calc: 'done', format: 'bar', order: 99 }) }
  }
  made.set(t.title, { db, rows }); return { db, rows: [...rows.values()] }
}
/** Put a ready-made template into a space, and give back its first page. */
export async function make(space: Space, e: Entry) {
  const { fill } = await import('../Editor'), made = new Map(), bodies: [string, string][] = []; let root = ''
  if (e.page) root = space.add({ parent: null, title: e.name, icon: e.icon, cover: e.cover, ...(e.parts.some(p => typeof p !== 'string') && { wide: true }) })
  const text = e.parts.map(p => {
    if (typeof p === 'string') return p
    const { db, rows } = build(space, e.page ? root : null, p, made); if (!e.page) { root = db; if (e.cover) space.set(db, { cover: e.cover }) }
    if (p.body) { bodies.push([space.add({ parent: db, kind: 'template', title: 'New from this template', icon: p.icon }), p.body]); for (const r of rows) bodies.push([r, p.body]) }
    return `{{database ${db}}}`
  }).join('\n\n')
  if (e.page) bodies.push([root, text])
  for (const [id, md] of bodies) await fill(space, id, md)
  return root
}
