import { newId, config, hour12, intoWeek, prefs } from './config'
import { COLORS, statusOptions, type Calc, type Filter, type Option, type Page, type Prop, type PropType, type Snap, type Sort, type Space, type Stage, type View } from './space'
import { FormulaError, parse, run, str, type Val } from './formula'

// ---------------------------------------------------------------- dates
const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?(\/\d{4}-\d\d-\d\d(T\d\d:\d\d)?)?$/.test(v)
/** A date can run to another one, written after a slash. */
export const startOf = (v: string) => v.split('/')[0], endOf = (v: string) => v.split('/')[1] ?? startOf(v)
export const spanOf = (a: string, b?: string) => !b || b === a || b.slice(0, a.length) < a.slice(0, b.length) ? a : `${a}/${b}`
/** A date without its time of day, if it has one. */
export const dayOf = (v: string) => v.slice(0, 10)
export const addDays = (s: string, n: number) => { const d = new Date(dayOf(s) + 'T12:00'); d.setDate(d.getDate() + n); return iso(d) }
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(dayOf(b) + 'T00:00Z') - Date.parse(dayOf(a) + 'T00:00Z')) / 86_400_000)
/** A new day that keeps the time an old date had, and how long it ran. */
export const onDay = (day: string, was?: string): string => { if (!was || day.length !== 10) return day; const a = startOf(was), b = endOf(was), s = day + a.slice(10); return b === a ? s : `${s}/${addDays(b, daysBetween(a, day))}${b.slice(10)}` }
export const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: hour12() })
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }), DAY_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }), NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
/** How a date property can write its dates. The first is used when none is chosen. */
export const DATES: Record<string, string> = { '': 'Short', full: 'Full date', mdy: 'Month/Day/Year', dmy: 'Day/Month/Year', ymd: 'Year/Month/Day', relative: 'Relative' }
const FULL = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
const HERE = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map(p => ({ year: 'y', month: 'm', day: 'd' } as Record<string, string>)[p.type] ?? '').join('')
/** The order day, month and year are typed in: the format's own, or else what is usual where this device is. */
export const orderOf = (format?: string) => [format, HERE].find(x => x === 'mdy' || x === 'dmy' || x === 'ymd') ?? 'ymd'
export const numeric = (s: string, order: string) => { const [y, m, d] = dayOf(s).split('-'); return [...order].map(c => c === 'y' ? y : c === 'm' ? m : d).join('/') }
const written = (s: string, format?: string) => {
  const d = new Date(dayOf(s) + 'T12:00'); if (isNaN(+d)) return s
  if (format === 'mdy' || format === 'dmy' || format === 'ymd') return numeric(s, format)
  if (format === 'full') return FULL.format(d)
  if (format === 'relative') { const n = daysBetween(iso(), s); if (n >= -1 && n <= 1) return ['Yesterday', 'Today', 'Tomorrow'][n + 1] }
  return (d.getFullYear() !== new Date().getFullYear() ? DAY_YEAR : DAY).format(d)
}
export const showDate = (s: string, format?: string): string => { if (s.includes('/')) { const a = startOf(s), b = endOf(s); return `${showDate(a, format)} → ${dayOf(a) === dayOf(b) && b[10] === 'T' ? clock(new Date(b)) : showDate(b, format)}` } const day = written(s, format); return day === s ? s : day + (s[10] === 'T' ? `, ${clock(new Date(s))}` : '') }

// ---------------------------------------------------------------- reading values
export const showTime = (t: number) => { const d = new Date(t); return `${showDate(iso(d))}, ${clock(d)}` }
export const byOrder = <T extends { order: number; id: string }>(o: Record<string, T>) => Object.values(o).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
export const propsOf = (db: Page) => byOrder(db.schema)
const alive = (s: Snap, id: string) => !!s.pages[id] && !s.pages[id].trashed
export const COMPUTED: PropType[] = ['formula', 'rollup', 'created', 'createdBy', 'edited', 'editedBy', 'button', 'id']
/** Types whose value is a person's id. */
export const isPerson = (p?: Prop) => p?.type === 'person' || p?.type === 'createdBy' || p?.type === 'editedBy'

/** For the far side of a relation: which rows point at this one. Built once per snapshot. */
const backs = new WeakMap<object, Map<string, Map<string, string[]>>>()
function pointing(s: Snap, db: string, prop: string) {
  let all = backs.get(s.pages); if (!all) backs.set(s.pages, (all = new Map()))
  const k = db + prop; let m = all.get(k)
  if (!m) { all.set(k, (m = new Map())); for (const r of Object.values(s.pages)) if (r.parent === db && r.kind === 'row' && !r.trashed) for (const to of r.props[prop] ?? []) { const l = m.get(to); if (l) l.push(r.id); else m.set(to, [r.id]) } }
  return m
}
const parsed = new Map<string, ReturnType<typeof parse> | FormulaError>()
const tree = (src: string) => { let t = parsed.get(src); if (!t) { try { t = parse(src) } catch (e) { t = e as FormulaError } if (parsed.size > 500) parsed.clear(); parsed.set(src, t) } if (t instanceof Error) throw t; return t }

/** A property's value, worked out if it is a formula, rollup or relation. Throws FormulaError with a reason if it cannot be. */
export function evaluate(s: Snap, row: Page, prop: Prop, stack: string[] = []): any {
  switch (prop.type) {
    case 'created': return iso(new Date(row.created))
    case 'edited': return iso(new Date(row.updated))
    case 'createdBy': return row.by
    case 'editedBy': return row.editor
    case 'button': return undefined
    case 'relation': { const l: string[] = (prop.reverse ? pointing(s, prop.to ?? '', prop.pair ?? '').get(row.id) ?? [] : row.props[prop.id] ?? []).filter((i: string) => alive(s, i)); return l.length ? l : undefined }
    case 'formula': case 'rollup': {
      const key = row.id + prop.id
      if (stack.includes(key) || stack.length > 40) throw new FormulaError('This goes round in a circle.')
      const next = [...stack, key]
      if (prop.type === 'rollup') return rollup(s, row, prop, next) ?? undefined
      if (!prop.formula?.trim()) return undefined
      return run(tree(prop.formula), (id, end) => asVal(s, row, id, next, end)) ?? undefined
    }
    default: return row.props[prop.id]
  }
}
/** What a formula sees: names rather than ids. */
function asVal(s: Snap, row: Page, id: string, stack: string[], end = false): Val {
  if (id === 'title') return row.title
  const p = s.pages[row.parent ?? '']?.schema[id]
  if (!p) throw new FormulaError('This uses a property that was deleted.')
  const v = evaluate(s, row, p, stack)
  if (p.type === 'checkbox') return !!v
  if (v === undefined || v === null) return null
  if (p.type === 'multi' || p.type === 'relation' || p.type === 'files') return names(s, p, v)
  return isPerson(p) || ['select', 'status', 'place'].includes(p.type) ? names(s, p, v)[0] ?? null : p.type === 'date' ? dayOf(end ? endOf(v) : v) : v
}
function rollup(s: Snap, row: Page, prop: Prop, stack: string[]): Val {
  const rel = s.pages[row.parent ?? '']?.schema[prop.via ?? '']
  if (rel?.type !== 'relation') throw new FormulaError('Choose a relation to look through.')
  const ids: string[] = evaluate(s, row, rel) ?? [], db = s.pages[rel.to ?? ''], calc: Calc = prop.calc ?? 'count'
  if (calc === 'count') return ids.length
  const of = prop.of === 'title' ? undefined : db?.schema[prop.of ?? '']
  if (calc === 'done') return ids.length ? Math.round(ids.filter(i => of ? yes(of, evaluate(s, s.pages[i], of, stack)) : isDone(db, s.pages[i])).length / ids.length * 100) : null
  if (!of && prop.of !== 'title') throw new FormulaError('Choose a property to add up.')
  const vals = ids.map(i => asVal(s, s.pages[i], prop.of!, stack)).flat().filter(v => v !== null && v !== '') as (string | number | boolean)[]
  if (calc === 'filled') return vals.length
  if (calc === 'list') return [...new Set(vals.map(str))].join(', ') || null
  if (!vals.length) return calc === 'sum' ? 0 : null
  if (calc === 'min' || calc === 'max') { const l = [...vals].sort((a, b) => typeof a === 'number' && typeof b === 'number' ? a - b : str(a) < str(b) ? -1 : 1); return calc === 'min' ? l[0] : l.at(-1)! }
  const t = vals.reduce<number>((a, v) => a + (Number(v) || 0), 0); return calc === 'sum' ? t : t / vals.length
}
export const valueOf = (s: Snap, row: Page, prop: Prop) => { try { return evaluate(s, row, prop) } catch { return undefined } }
/** Why a formula or rollup has no answer. */
export const problem = (s: Snap, row: Page, prop: Prop) => { try { evaluate(s, row, prop); return '' } catch (e: any) { return e instanceof FormulaError ? e.message : 'This could not be worked out.' } }

function names(s: Snap, p: Prop, v: any): string[] {
  const l = [v].flat()
  return isPerson(p) ? l.map(i => s.people[i]?.name ?? '') : ['select', 'multi', 'status'].includes(p.type) ? l.map(i => p.options?.find(o => o.id === i)?.name ?? '').filter(Boolean) : p.type === 'relation' ? l.map(i => s.pages[i]?.title || 'Untitled') : p.type === 'files' || p.type === 'place' ? l.map(f => f?.name ?? '') : p.type === 'id' ? l.map(x => (p.prefix ? p.prefix + '-' : '') + str(x)) : p.type === 'date' ? l.map(x => str(x).replace('/', ' → ')) : l.map(x => str(x))
}
/** Any value as text, for searching, sorting and changing type. */
export const plain = (s: Snap, p: Prop, v: any): string => v === undefined || v === null ? '' : names(s, p, v).join(', ')
export const FORMATS: Record<string, string> = { '': 'Number', plain: 'No separators', percent: 'Percent', bar: 'Progress bar', stars: 'Stars', USD: 'US dollar', EUR: 'Euro', GBP: 'Pound', CAD: 'Canadian dollar', AUD: 'Australian dollar', JPY: 'Yen', CNY: 'Yuan', INR: 'Rupee', KRW: 'Won', BRL: 'Real', MXN: 'Mexican peso', CHF: 'Swiss franc', SEK: 'Swedish krona', NOK: 'Norwegian krone', DKK: 'Danish krone', PLN: 'Zloty', ZAR: 'Rand', NZD: 'New Zealand dollar', TRY: 'Turkish lira' }
export function showNumber(n: number, p?: Prop) {
  const f = p?.format
  if (f === 'plain') return String(Math.round(n * 1e6) / 1e6)
  if (f && /^[A-Z]{3}$/.test(f)) return n.toLocaleString(undefined, { style: 'currency', currency: f, ...(Number.isInteger(n) && { minimumFractionDigits: 0 }), maximumFractionDigits: 2 })
  return NUMBER.format(n) + (f === 'percent' || p?.type === 'rollup' && p.calc === 'done' ? '%' : '')
}

// ---------------------------------------------------------------- what counts as done
const DONE = /^(done|complete|completed|finished|closed|shipped|resolved)$/i
export const statusProp = (db?: Page) => { if (!db) return; const l = propsOf(db); return l.find(p => p.type === 'status') ?? l.find(p => p.type === 'select' && /status|state|stage/i.test(p.name)) ?? l.find(p => p.type === 'select' && p.options?.some(o => DONE.test(o.name))) ?? l.find(p => p.type === 'checkbox') }
const TODO = /^(to.?do|not started|backlog|planned|new|open|next|later|waiting|want to .*)$/i
export const STAGES: Record<Stage, string> = { todo: 'To do', doing: 'In progress', done: 'Done' }
const steps = Object.keys(STAGES) as Stage[]
export const guessStage = (name: string): Stage => DONE.test(name) ? 'done' : TODO.test(name) ? 'todo' : 'doing'
export const byStage = (l: Option[]) => steps.flatMap(g => l.filter(o => (o.group ?? 'doing') === g))
/** Turn plain options into status options, going by their names. If none sounds finished, the last one is. */
export function staged(l: Option[]) { const out = l.map(o => ({ ...o, group: o.group ?? guessStage(o.name) })); if (out.length > 1) { if (!out.some(o => o.group === 'done')) out.at(-1)!.group = 'done'; if (!out.some(o => o.group === 'todo') && out[0].group === 'doing') out[0].group = 'todo' } return byStage(out) }
const yes = (p: Prop, v: any) => p.type === 'status' ? !!v && p.options?.find(o => o.id === v)?.group === 'done' : p.type === 'select' ? !!v && v === (p.options?.find(o => DONE.test(o.name)) ?? p.options?.at(-1))?.id : v === true
export const isDone = (db: Page | undefined, row: Page) => { const p = statusProp(db); return !!p && yes(p, row.props[p.id]) }

// ---------------------------------------------------------------- sprints
export function sprintsOf(s: Snap, db: Page) {
  const c = db.sprint; if (!c || !alive(s, c.db)) return null
  const list = Object.values(s.pages).filter(r => r.parent === c.db && r.kind === 'row' && !r.trashed).sort((a, b) => String(a.props[c.start] ?? '9').localeCompare(String(b.props[c.start] ?? '9')) || a.order - b.order)
  const open = list.filter(r => !r.props[c.done]), now = iso()
  const current = open.findLast(r => r.props[c.start] && r.props[c.start] <= now) ?? open[0]
  return { ...c, list, current, next: open.find(r => r !== current && String(r.props[c.start] ?? '9') >= String(current?.props[c.start] ?? '')) }
}

// ---------------------------------------------------------------- groups
export type Span = NonNullable<View['by']>
export const SPANS: Record<Span, string> = { near: 'How soon', day: 'Day', week: 'Week', month: 'Month', year: 'Year' }
/** Whether rows can be put in groups by this property. */
export const canGroup = (p: Prop) => !['files', 'button'].includes(p.type)
/** A group: what tells it from others, its name, and where it comes among them. */
export interface Bucket { id: string; name: string; at: number | string }
const monday = (d: string) => addDays(d, -intoWeek(new Date(dayOf(d) + 'T12:00'))) /* or whichever day the week begins with here */, monthName = (d: string) => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
/** The stretch of time a day belongs to. Its key is the first day of it, so a row put there can take that day. */
export function dateBucket(d: string, by: Span = 'near', now = iso()): Bucket {
  d = dayOf(d); const k = d + by + now + (prefs().week ?? ''); let b = buckets.get(k); if (!b) { if (buckets.size > 5000) buckets.clear(); buckets.set(k, b = findBucket(d, by, now)) } return b
}
const buckets = new Map<string, Bucket>() // naming a month is slow, and a big database asks thousands of times
function findBucket(d: string, by: Span, now: string): Bucket {
  if (by === 'day') return { id: d, name: d === now ? 'Today' : d === addDays(now, 1) ? 'Tomorrow' : d === addDays(now, -1) ? 'Yesterday' : showDate(d), at: d }
  if (by === 'week') { const a = monday(d), here = monday(now); return { id: a, name: a === here ? 'This week' : a === addDays(here, 7) ? 'Next week' : a === addDays(here, -7) ? 'Last week' : `${showDate(a)} to ${showDate(addDays(a, 6))}`, at: a } }
  if (by === 'month') { const a = d.slice(0, 8) + '01'; return { id: a, name: monthName(a), at: a } }
  if (by === 'year') return { id: d.slice(0, 5) + '01-01', name: d.slice(0, 4), at: d.slice(0, 4) }
  const n = daysBetween(now, d), to = (id: string, name: string, at: string) => ({ id, name, at })
  if (n === 0) return to(now, 'Today', now); if (n === 1) return to(d, 'Tomorrow', d); if (n === -1) return to(d, 'Yesterday', d)
  if (n > 1 && n <= 7) return to(addDays(now, 2), 'Next 7 days', addDays(now, 2)); if (n < -1 && n >= -7) return to(addDays(now, -7), 'Last 7 days', addDays(now, -7))
  const same = d.slice(0, 7) === now.slice(0, 7), first = d.slice(0, 8) + '01', month = monthName(first)
  return n > 0 ? to(same || first < addDays(now, 8) ? addDays(now, 8) : first, same ? `Later in ${month}` : month, first < addDays(now, 8) ? addDays(now, 8) : first) : to(first, same ? `Earlier in ${month}` : month, first)
}
/** The groups a row belongs to. None means it goes under "Not set". */
export function bucketsOf(s: Snap, p: Prop, r: Page, how: Pick<View, 'by' | 'step'> = {}): Bucket[] {
  const v = valueOf(s, r, p); if (p.type === 'checkbox') return [v ? { id: 'yes', name: p.name, at: 1 } : { id: 'no', name: `Not ${p.name}`, at: 0 }]
  if (v === undefined || v === null || v === '') return []
  if (p.type === 'select' || p.type === 'status' || p.type === 'multi') return [v].flat().flatMap(id => { const i = p.options?.findIndex(o => o.id === id) ?? -1; return i < 0 ? [] : [{ id, name: p.options![i].name, at: i }] })
  if (isPerson(p)) return s.people[v] ? [{ id: v, name: s.people[v].name, at: s.people[v].name }] : []
  if (p.type === 'relation') return (v as string[]).map(id => ({ id, name: s.pages[id]?.title || 'Untitled', at: s.pages[id]?.order ?? 0 }))
  if (typeof v === 'boolean') return [{ id: v ? 'yes' : 'no', name: v ? 'Yes' : 'No', at: +v }]
  if (typeof v === 'number' && p.type !== 'id') { const n = how.step ?? 0; if (!n) return [{ id: String(v), name: showNumber(v, p), at: v }]; const a = Math.round(Math.floor(v / n) * n * 1e6) / 1e6; return [{ id: String(a), name: `${showNumber(a, p)} to ${showNumber(a + n, p)}`, at: a }] }
  if (isDay(v)) return [dateBucket(v, how.by)]
  const t = plain(s, p, v).trim(); return t ? [{ id: t, name: t, at: typeof v === 'number' ? v : t.toLowerCase() }] : []
}
export const byBucket = (a: Bucket, b: Bucket) => typeof a.at === 'number' && typeof b.at === 'number' ? a.at - b.at : String(a.at).localeCompare(String(b.at), undefined, { numeric: true })
/** Whether moving a row to another group can change what puts it there. */
export const canRegroup = (p?: Prop) => !!p && !COMPUTED.includes(p.type)
/** What a row's value becomes when it is moved from one group to another. No old group means it is new there. */
export function regrouped(p: Prop, was: any, to: string, from?: string): any {
  if (p.type === 'checkbox') return to === 'yes' || undefined
  if (p.type === 'multi' || p.type === 'relation') { const l = (Array.isArray(was) ? was as string[] : []).filter(x => x !== from && x !== to); if (!to) return undefined; return p.one ? [to] : [...l, to] }
  if (!to) return undefined
  if (p.type === 'number') return Number(to)
  if (p.type === 'date') return onDay(to, typeof was === 'string' ? was : undefined)
  return p.type === 'place' ? { name: to } : to
}

// ---------------------------------------------------------------- filtering and sorting
export const kindOf = (s: Snap, p: Prop, rows: Page[] = []): 'number' | 'date' | 'pick' | 'check' | 'text' => {
  if (['date', 'created', 'edited'].includes(p.type)) return 'date'
  if (isPerson(p) || ['select', 'multi', 'status', 'relation'].includes(p.type)) return 'pick'
  if (p.type === 'checkbox') return 'check'
  if (p.type === 'number') return 'number'
  if (p.type === 'formula' || p.type === 'rollup') for (const r of rows) { const v = valueOf(s, r, p); if (v !== undefined) return typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'check' : isDay(v) ? 'date' : 'text' }
  return 'text'
}
/** A filter still missing its value hides nothing. */
export const ready = (f: Filter) => ['empty', 'filled', 'today', 'past', 'next', 'last', 'week', 'month', 'current'].includes(f.op) || f.value !== undefined && f.value !== ''
export function passes(s: Snap, db: Page, r: Page, filters: Filter[] = [], any = false) {
  const list = filters.filter(f => ready(f) && (f.prop === 'title' || db.schema[f.prop])); if (!list.length) return true
  return list[any ? 'some' : 'every'](f => {
    const title = f.prop === 'title', p = db.schema[f.prop], raw = title ? r.title || undefined : valueOf(s, r, p), date = !title && isDay(raw), v = date ? dayOf(raw) : raw, last = date ? dayOf(endOf(raw)) : v, blank = v === undefined || v === '', now = iso()
    switch (f.op) {
      case 'empty': return blank
      case 'filled': return !blank
      case 'today': return !blank && String(v) <= now && String(last) >= now
      case 'past': return !blank && String(last) < now
      case 'next': return !blank && String(last) >= now && String(v) <= addDays(now, Number(f.value) || 7)
      case 'last': return !blank && String(v) <= now && String(last) >= addDays(now, -(Number(f.value) || 7))
      case 'week': { const a = monday(now); return !blank && String(last) >= a && String(v) <= addDays(a, 6) }
      case 'month': return !blank && String(last) >= now.slice(0, 8) + '01' && String(v).slice(0, 7) <= now.slice(0, 7)
      case 'current': { const c = sprintsOf(s, db)?.current; return !!c && [v].flat().includes(c.id) }
    }
    if (f.op === 'more' || f.op === 'less') { if (blank) return false; const c = typeof v === 'number' ? v - Number(f.value) : String(v).localeCompare(String(f.value)); return f.op === 'more' ? c > 0 : c < 0 }
    const want = f.value === 'me' && isPerson(p) ? config.me?.id : f.value
    const hit = p?.type === 'checkbox' || typeof v === 'boolean' ? !!v === (want === 'yes') : f.op === 'has' ? (title ? r.title : plain(s, p, v)).toLowerCase().includes(String(want).toLowerCase()) : [v].flat().map(String).includes(String(want))
    return f.op === 'not' ? !hit : hit
  })
}
export const sortsOf = (v?: Pick<View, 'sort' | 'sorts'>): Sort[] => v?.sorts ?? (v?.sort ? [v.sort] : [])
/** The first colour rule a row fits. */
export const hueOf = (s: Snap, db: Page, view: View | undefined, r: Page) => view?.hues?.find(h => h.filters.some(ready) && passes(s, db, r, h.filters))?.color
export function rowsFor(s: Snap, db: Page, view: Pick<View, 'filters' | 'any' | 'sort' | 'sorts'>, all: Page[]) {
  // Later sorts run first, so that earlier ones win and ties keep their order.
  return sortsOf(view).reduceRight((l, o) => sortBy(s, db, o, l), view.filters?.length ? all.filter(r => passes(s, db, r, view.filters, view.any)) : all)
}
function sortBy(s: Snap, db: Page, o: Sort, out: Page[]) {
  const p = db.schema[o.prop]; if (!p && o.prop !== 'title') return out
  const key = (r: Page) => { const v = p ? valueOf(s, r, p) : r.title; return p?.type === 'created' ? r.created : p?.type === 'edited' ? r.updated : p?.type === 'select' || p?.type === 'status' ? p.options?.findIndex(x => x.id === v) : typeof v === 'number' ? v : typeof v === 'boolean' ? +v : p ? plain(s, p, v) : v }
  return out.map(r => [r, key(r)] as const).sort(([, x], [, y]) => {
    const nx = x === undefined || x === '' || x === -1, ny = y === undefined || y === '' || y === -1
    if (nx || ny) return +nx - +ny // blanks always last
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * (o.desc ? -1 : 1)
  }).map(([r]) => r)
}
/** The line of totals under a table. */
export const SUMS: Record<string, string> = { count: 'Count all', filled: 'Count filled in', empty: 'Count empty', unique: 'Count different', share: 'Percent filled in', done: 'Percent done', sum: 'Sum', avg: 'Average', median: 'Median', min: 'Smallest', max: 'Largest', range: 'Range', first: 'Earliest', last: 'Latest', days: 'Days between' }
export const sumsFor = (s: Snap, p: Prop | undefined, rows: Page[]) => { const k = p ? kindOf(s, p, rows) : 'text'; return ['count', ...(p?.type === 'checkbox' ? [] : ['filled', 'empty', 'unique', 'share']), ...(p?.type === 'checkbox' || p?.type === 'status' ? ['done'] : []), ...(k === 'number' ? ['sum', 'avg', 'median', 'min', 'max', 'range'] : []), ...(k === 'date' ? ['first', 'last', 'days'] : [])] }
export function sumUp(s: Snap, p: Prop | undefined, rows: Page[], how: string): string {
  const all = rows.map(r => p ? valueOf(s, r, p) : r.title), has = all.filter(v => v !== undefined && v !== '' && v !== false), pc = (n: number) => rows.length ? `${Math.round(n / rows.length * 100)}%` : '0%'
  if (how === 'count') return showNumber(rows.length); if (how === 'filled') return showNumber(has.length); if (how === 'empty') return showNumber(rows.length - has.length); if (how === 'share') return pc(has.length)
  if (how === 'unique') return showNumber(new Set(has.flatMap(v => Array.isArray(v) ? v.map(x => JSON.stringify(x)) : JSON.stringify(v))).size)
  if (how === 'done') return pc(all.filter(v => p && yes(p, v)).length)
  if (how === 'first' || how === 'last' || how === 'days') { const d = has.filter(isDay).map(how === 'first' ? startOf : endOf).sort(); if (how === 'days') d.unshift(has.filter(isDay).map(startOf).sort()[0]); return !d[0] ? '' : how === 'days' ? showNumber(daysBetween(d[0], d.at(-1)!)) : showDate(d.at(how === 'first' ? 0 : -1)!) }
  const n = has.filter((v): v is number => typeof v === 'number').sort((a, b) => a - b); if (!n.length) return ''
  const t = n.reduce((a, b) => a + b, 0), m = n.length >> 1, out = { sum: t, avg: t / n.length, median: n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2, min: n[0], max: n.at(-1)!, range: n.at(-1)! - n[0] }[how]
  return out === undefined ? '' : showNumber(out, p)
}
/** New rows match simple filters, so they do not vanish the moment they are made. */
export function defaults(s: Snap, db: Page, filters: Filter[] = []) {
  const out: Record<string, any> = {}
  for (const f of filters) {
    const p = db.schema[f.prop]; if (!p || COMPUTED.includes(p.type) || p.reverse) continue
    if (f.op === 'current') { const c = sprintsOf(s, db)?.current; if (c) out[p.id] = [c.id] }
    else if (f.op === 'today') out[p.id] = iso()
    else if (f.op === 'is' && f.value !== undefined && f.value !== '') out[p.id] = p.type === 'multi' || p.type === 'relation' ? [f.value] : p.type === 'number' ? Number(f.value) : p.type === 'checkbox' ? f.value === 'yes' || undefined : f.value === 'me' && p.type === 'person' ? config.me?.id : f.value
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out
}

// ---------------------------------------------------------------- changing a property's type
export const newOption = (name: string, i: number): Option => ({ id: newId(), name, color: COLORS[i % COLORS.length] })
export function readDay(t: string): string | undefined {
  t = t.trim(); if (t.includes('→')) { const [a, b] = t.split('→').map(readDay); return a && spanOf(a, b) }
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t)
  if (m) { const s = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`, d = new Date(s + 'T12:00'); return !isNaN(+d) && iso(d) === s ? s : undefined }
  if (!/\d/.test(t) || /^[\d.,]+$/.test(t) || !/\d{4}|[a-z]{3}/i.test(t)) return undefined
  const d = new Date(/\d{4}/.test(t) ? t : `${t} ${new Date().getFullYear()}`); return isNaN(+d) ? undefined : iso(d)
}
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
/** A date in numbers, such as 28/12/2026 or 12/28, in the order given. */
function readNumeric(t: string, order: string) {
  const m = /^(\d{1,4})[/.-](\d{1,2})(?:[/.-](\d{1,4}))?\.?$/.exec(t); if (!m) return undefined
  const o = !m[3] ? order.replace('y', '') : m[1].length > 2 ? 'ymd' : order === 'ymd' && m[3].length > 2 ? 'dmy' : order, at = (c: string) => m[o.indexOf(c) + 1]
  const y = m[3] ? at('y') : String(new Date().getFullYear()), s = `${y.length < 3 ? 2000 + Number(y) : y}-${pad(+at('m'))}-${pad(+at('d'))}`, d = new Date(s + 'T12:00')
  return !isNaN(+d) && iso(d) === s ? s : undefined
}
/** A date as people say it: "tomorrow 9am", "friday at 14:30", "in 2 hours", "5 March". */
export function readWhen(t: string, now = new Date(), /** How numbers are ordered, if they may be read as a date. */ order?: string): string | undefined {
  t = t.trim().toLowerCase().replace(/\s+/g, ' '); if (!t) return undefined
  const today = iso(now), full = (d: Date) => `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`, soon = /^in (?:(\d{1,3})|an?) (minute|min|hour|day|week|month)s?$/.exec(t)
  if (soon) { const n = Number(soon[1] ?? 1), d = new Date(now); if (soon[2].startsWith('min')) { d.setMinutes(d.getMinutes() + n); return full(d) } if (soon[2] === 'hour') { d.setHours(d.getHours() + n); return full(d) } if (soon[2] === 'month') { d.setMonth(d.getMonth() + n); return iso(d) } return addDays(today, n * (soon[2] === 'week' ? 7 : 1)) }
  let time = ''; const c = /(?:^|\s)(?:at )?(?:(\d{1,2})(?::(\d\d))? ?(am|pm)|(\d{1,2}):(\d\d)|(noon|midday))$/.exec(t)
  if (c) { let h = c[6] ? 12 : Number(c[1] ?? c[4]); const m = Number(c[2] ?? c[5] ?? 0); if (c[3]) { if (h < 1 || h > 12) return undefined; h = h % 12 + (c[3] === 'pm' ? 12 : 0) } if (h > 23 || m > 59) return undefined; time = `T${pad(h)}:${pad(m)}`; t = t.slice(0, c.index).replace(/,$/, '').trim() }
  const w = /^(?:next |on |this )?([a-z]+)$/.exec(t)?.[1] ?? '', i = w.length > 2 ? WEEKDAYS.findIndex(d => d.startsWith(w)) : -1
  let day = !t ? time && time <= full(now).slice(10) ? addDays(today, 1) : today : t === 'today' ? today : t === 'tonight' ? (time ||= 'T20:00', today) : /^tom(o(r(r(ow?)?)?)?)?$/.test(t) ? addDays(today, 1) : t === 'yesterday' ? addDays(today, -1) : t === 'next week' ? addDays(today, 7) : i >= 0 ? addDays(today, (i - now.getDay() + 6) % 7 + 1) : order && /^[\d/.-]+$/.test(t) ? readNumeric(t, order) : readDay(t)
  return day && day + time
}
export function readNumber(t: string) { const c = t.replace(/[\s,_%$€£¥]/g, ''); return c && Number.isFinite(Number(c)) ? Number(c) : undefined }
export const readEmail = (t: string) => { t = t.trim().replace(/^mailto:/i, ''); return /^[^\s@<>?&]+@[^\s@<>?&]+\.[^\s@<>?&]+$/.test(t) ? t : undefined }
export const readPhone = (t: string) => { t = t.trim().replace(/^tel:/i, ''); return /^[+(]?[\d\s().\-/]+(\s*(x|ext\.?|#)\s*\d+)?$/i.test(t) && t.replace(/\D/g, '').length >= 3 ? t : undefined }
/** Change a property's type and carry over every value that fits. Returns how many did not, and a way back. */
export function changeType(space: Space, db: Page, prop: Prop, type: PropType) {
  const s = space.snap, rows = Object.values(s.pages).filter(r => r.parent === db.id && (r.kind === 'row' || r.kind === 'template'))
  const before = rows.map(r => [r.id, r.props[prop.id]] as const), pair = prop.pair && prop.to ? s.pages[prop.to]?.schema[prop.pair] : undefined
  const next: Prop = { id: prop.id, name: prop.name, type, order: prop.order }, picks = type === 'select' || type === 'multi' || type === 'status'
  const options: Option[] = !picks ? [] : prop.options?.length ? type === 'status' ? staged(prop.options) : prop.options.map(({ group: _, ...o }) => o) : type === 'status' ? statusOptions() : []; let lost = 0
  const option = (n: string) => { let o = options.find(o => o.name.toLowerCase() === n.toLowerCase()); if (!o) options.push((o = { ...newOption(n, options.length), ...(type === 'status' && { group: guessStage(n) }) })); return o.id }
  const after = rows.map(r => {
    const v = valueOf(s, r, prop), t = plain(s, prop, v).trim(); let out: any
    if (v !== undefined && v !== '' && t) {
      const parts = (Array.isArray(v) ? v.map(x => plain(s, prop, [x])) : t.split(/[,;\n]/)).map(x => x.trim()).filter(Boolean)
      switch (type) {
        case 'text': out = t; break
        case 'number': out = typeof v === 'boolean' ? +v : typeof v === 'number' ? v : readNumber(t); break
        case 'select': out = option(parts.length > 1 && !Array.isArray(v) ? t : parts[0]); if (Array.isArray(v) && v.length > 1) lost++; break
        case 'status': out = v === true ? options.find(o => o.group === 'done')?.id : option(parts.length > 1 && !Array.isArray(v) ? t : parts[0]); if (Array.isArray(v) && v.length > 1) lost++; break
        case 'multi': out = [...new Set(parts.map(option))]; break
        case 'id': { const n = readNumber(/\d+$/.exec(t)?.[0] ?? ''); out = n || undefined; break }
        case 'date': out = readDay(t); break
        case 'checkbox': out = prop.type === 'status' ? yes(prop, v) || undefined : /^(yes|true|done|x|1|checked|complete|completed|finished)$/i.test(t) || undefined; if (!out && (prop.type === 'status' || /^(no|false|0)$/i.test(t))) lost--; break
        case 'person': out = isPerson(prop) ? v : Object.values(s.people).find(p => p.name.toLowerCase() === parts[0]?.toLowerCase())?.id; break
        case 'url': out = t; break
        case 'email': out = readEmail(t); break
        case 'phone': out = readPhone(t); break
        case 'files': out = /^https?:\/\//.test(t) ? [{ name: t.replace(/^https?:\/\//, '').slice(0, 60), url: t }] : undefined; break
        case 'place': out = { name: t }; break
      }
      if (out === undefined && !COMPUTED.includes(prop.type)) lost++
    }
    return [r.id, out] as const
  })
  if (picks) next.options = type === 'status' ? byStage(options) : options
  const write = (list: readonly (readonly [string, any])[], p: Prop) => { space.quiet++; space.edit(() => { for (const [id, v] of list) { const m = space.pages.get(id)?.get('props'); if (v === undefined) m?.delete(prop.id); else m?.set(prop.id, v) } space.setSchema(db.id, p) }); space.quiet-- }
  write(after, next)
  if (pair) space.dropSchema(prop.to!, pair.id)
  return { lost: Math.max(0, lost), undo: () => { write(before, prop); if (pair) space.setSchema(prop.to!, pair) } }
}
/** The first date after both the last one and today. A rule for the 31st lands on the last day of shorter months, and goes back to the 31st after. */
export function nextDay(from: string, r: { every: string; n: number; day?: number }, today = iso()) {
  const day = r.day ?? Number(from.slice(8, 10)); let d = from.slice(0, 10)
  const step = () => {
    if (r.every === 'day') return addDays(d, r.n); if (r.every === 'week') return addDays(d, 7 * r.n)
    if (r.every === 'workday') { do d = addDays(d, 1); while ([0, 6].includes(new Date(d + 'T12:00').getDay())); return d }
    const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1 + r.n, last = new Date(y, m + 1, 0).getDate(); return iso(new Date(y, m, Math.min(day, last), 12))
  }
  for (let i = 0; i < 5000; i++) { d = step(); if (d > today) break }
  return d
}
