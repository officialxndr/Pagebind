// What people without an account may see: pages and forms someone chose to share with a link.
// Nothing is ever sent from the live documents themselves. Each answer is a fresh copy that holds only what was shared.
import { createHash } from 'node:crypto'
import * as Y from 'yjs'
import { newId } from './db.ts'

export interface Link { token: string; space: string; page: string; kind: 'page' | 'form' | 'calendar' | 'agenda'; view: string }
type Any = Record<string, any>
/** What a page may tell the world. Not here: who made it, who it was given to, mentions, automations and comments. */
const TELL = ['kind', 'title', 'about', 'icon', 'cover', 'coverY', 'credit', 'order', 'created', 'updated', 'links', 'wide', 'small', 'font', 'sub', 'sprint', 'props', 'schema', 'views']
/** Kinds of question a stranger can answer. People, files, places and links to other rows would show or take more than they should. */
const ASK = ['text', 'number', 'select', 'multi', 'status', 'date', 'checkbox', 'url', 'email', 'phone']

const pagesOf = (doc: Y.Doc) => { const out: Record<string, Any> = {}; for (const [id, m] of doc.getMap<Y.Map<any>>('pages')) out[id] = m.toJSON(); return out }
const gone = (all: Record<string, Any>, id: string) => { const seen = new Set<string>(); for (let p: string | undefined = id; p && !seen.has(p); p = all[p]?.parent) { if (!all[p]) return p !== id ? false : true; if (all[p].trashed) return true; seen.add(p) } return false }

/** The page, everything inside it, and the synced blocks it shows. */
export function sharedPages(doc: Y.Doc, root: string) {
  const all = pagesOf(doc), out = new Map<string, Any>(); if (!all[root] || all[root].kind === 'template' || gone(all, root)) return out
  const under = new Map<string, string[]>(); for (const [id, p] of Object.entries(all)) if (p.parent) under.set(p.parent, [...(under.get(p.parent) ?? []), id])
  const take = (id: string) => { const p = all[id]; if (!p || out.has(id) || p.trashed || p.draft || p.kind === 'template') return; out.set(id, p); for (const l of p.links ?? []) if (all[l]?.kind === 'synced') take(l); for (const k of under.get(id) ?? []) take(k) }
  take(root); return out
}
/** The page list of a share, as a small space of its own. */
export function sharedSpace(doc: Y.Doc, root: string, shared: Map<string, Any>) {
  const all = pagesOf(doc), to = new Y.Doc(), pages = to.getMap<any>('pages'), people = to.getMap<any>('people'), known = doc.getMap<any>('people').toJSON(), who = new Set<string>()
  const put = (id: string, p: Any, parent: string | null) => { const m = new Y.Map<any>(); for (const k of TELL) if (p[k] !== undefined) m.set(k, ['props', 'schema', 'views'].includes(k) ? new Y.Map(Object.entries(p[k])) : p[k]); m.set('parent', parent); pages.set(id, m) }
  const schema = (p: Any) => Object.fromEntries(Object.entries<Any>(p.schema ?? {}).map(([k, { actions: _, ...v }]) => [k, v]))
  to.transact(() => {
    for (const [id, p] of shared) {
      const db = p.kind === 'row' ? all[p.parent] : undefined, props: Any = {}; let made: Any = {}
      for (const [k, v] of Object.entries<any>(p.props ?? {})) { const t = db?.schema?.[k]; if (!t) continue; if (t.type === 'person') who.add(v); props[k] = t.type === 'relation' ? (Array.isArray(v) ? v.filter(x => shared.has(x)) : []) : v }
      for (const t of Object.values<Any>(db?.schema ?? {})) { if (t.type === 'createdBy' && p.by) { made.by = p.by; who.add(p.by) } if (t.type === 'editedBy' && p.editor) { made.editor = p.editor; who.add(p.editor) } }
      put(id, { ...p, props, ...(p.schema && { schema: schema(p) }), links: (p.links ?? []).filter((l: string) => shared.has(l)) }, id === root ? (db ? p.parent : null) : p.parent ?? null)
      for (const [k, v] of Object.entries(made)) pages.get(id).set(k, v)
      if (id === root && db && !shared.has(p.parent)) put(p.parent, { kind: 'db', title: db.title, icon: db.icon, order: 0, schema: schema(db), views: {}, props: {} }, null) // names the columns of a row shared by itself
    }
    for (const id of who) if (known[id]) people.set(id, { id, name: known[id].name, color: known[id].color })
  })
  return Buffer.from(Y.encodeStateAsUpdate(to)).toString('base64')
}
/** A page's text without its past, its comments, or what its buttons do. */
export function sharedText(doc: Y.Doc) {
  const to = new Y.Doc()
  const copy = (n: any): any => {
    if (n instanceof Y.XmlText) { const t = new Y.XmlText(); t.applyDelta(n.toDelta().map((d: any) => d.attributes ? { ...d, attributes: Object.fromEntries(Object.entries(d.attributes).filter(([k]) => !k.startsWith('comment'))) } : d)); return t }
    const e = new Y.XmlElement(n.nodeName); for (const [k, v] of Object.entries<any>(n.getAttributes())) e.setAttribute(k, n.nodeName === 'button' && k === 'actions' ? '[]' : v)
    e.insert(0, n.toArray().map(copy)); return e
  }
  to.transact(() => { to.getXmlFragment('body').insert(0, doc.getXmlFragment('body').toArray().map(copy)) })
  return Buffer.from(Y.encodeStateAsUpdate(to)).toString('base64')
}

/** The questions of a shared form, or null when it is gone. */
export function sharedForm(doc: Y.Doc, page: string, view: string) {
  const all = pagesOf(doc), db = all[page], v = db?.views?.[view]; if (!db || v?.type !== 'form' || gone(all, page)) return null
  const must: string[] = v.required ?? []
  return { title: v.name === 'Form' ? db.title || 'Form' : v.name, intro: v.intro ?? '', icon: db.icon ?? '', fields: Object.values<Any>(db.schema ?? {}).filter(p => ASK.includes(p.type) && !v.hidden?.includes(p.id)).sort((a, b) => a.order - b.order).map(p => ({ id: p.id, name: p.name, type: p.type, time: p.time, must: must.includes(p.id), options: p.options?.map((o: Any) => ({ id: o.id, name: o.name })) })) }
}
/** Checks an answer against the questions. Anything that was not asked for is dropped. */
export function answer(form: NonNullable<ReturnType<typeof sharedForm>>, b: Any): { title: string; props: Any } | string {
  const title = typeof b.title === 'string' ? b.title.trim().slice(0, 300) : '', props: Any = {}, given: Any = b.props && typeof b.props === 'object' ? b.props : {}; if (!title) return 'Please fill in the name.'
  for (const f of form.fields) {
    const v = Object.hasOwn(given, f.id) ? given[f.id] : undefined, one = (x: any) => f.options?.some((o: Any) => o.id === x), str = typeof v === 'string' ? v.trim().slice(0, 5000) : ''; let ok: any
    switch (f.type) {
      case 'text': ok = str || undefined; break
      case 'number': ok = v !== '' && v !== null && Number.isFinite(Number(v)) && ['string', 'number'].includes(typeof v) ? Number(v) : undefined; break
      case 'select': case 'status': ok = one(v) ? v : undefined; break
      case 'multi': { const l = Array.isArray(v) ? [...new Set(v.filter(one))] : []; ok = l.length ? l : undefined; break }
      case 'date': ok = /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(str) && !Number.isNaN(Date.parse(str)) ? str : undefined; break
      case 'checkbox': ok = v === true || undefined; break
      case 'url': ok = /^https?:\/\/\S+$/i.test(str) ? str : undefined; break
      case 'email': ok = /^[^\s@<>?&]+@[^\s@<>?&]+\.[^\s@<>?&]+$/.test(str) ? str : undefined; break
      case 'phone': ok = /^[+(]?[\d\s().\-/x#]{3,40}$/i.test(str) ? str : undefined; break
    }
    if (ok === undefined && f.must && f.type !== 'checkbox') return `Please fill in “${f.name}”.`
    if (ok === undefined && str) return `“${f.name}” does not look right.`
    if (ok !== undefined) props[f.id] = ok
  }
  return { title, props }
}
/** Whether changes can be suggested to a page: it has text, is not thrown away, and is not a suggestion itself. */
export function canSuggest(doc: Y.Doc, page: string) { const all = pagesOf(doc), p = all[page]; return !!p && !gone(all, page) && !p.draft && (p.kind === 'page' || p.kind === 'row') }
/** Puts a changed copy of a page beside it, for someone who can edit to look at. */
export function addDraft(doc: Y.Doc, page: string, id: string, by: { id: string; name: string }) {
  const p = doc.getMap<Y.Map<any>>('pages').get(page), m = new Y.Map<any>(), t = Date.now(); if (!p) return
  for (const [k, v] of Object.entries({ kind: 'synced', title: p.get('title') ?? '', icon: p.get('icon') ?? '', parent: page, order: 1, created: t, updated: t, by: by.id, editor: by.id, rev: id, draft: { of: page, sent: t } })) m.set(k, v)
  m.set('props', new Y.Map()); doc.getMap('pages').set(id, m)
  const people = doc.getMap<any>('people'); if (!people.get(by.id)) people.set(by.id, { id: by.id, name: by.name, color: '#5b5f6b' }) // someone who can only look has never been able to add their own name
}
export function addAnswer(doc: Y.Doc, db: string, a: { title: string; props: Any }) {
  const pages = doc.getMap<Y.Map<any>>('pages'); let last = 0; for (const p of pages.values()) if (p.get('parent') === db) last = Math.max(last, Number(p.get('order')) || 0)
  const m = new Y.Map<any>(), t = Date.now(); for (const [k, v] of Object.entries({ kind: 'row', title: a.title, parent: db, order: last + 1, created: t, updated: t })) m.set(k, v)
  m.set('props', new Y.Map(Object.entries(a.props))); pages.set(newId(), m)
}

const say = (s: string) => s.replace(/[\\;,]/g, c => '\\' + c).replace(/\r?\n/g, '\\n'), utc = (n: number) => new Date(n || 0).toISOString().replace(/[-:]|\.\d+/g, ''), two = (n: number) => String(n).padStart(2, '0'), DAY = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?$/
// Times are written without a zone, so 9:00 is 9:00 wherever it is read, as in Pagebind itself.
const when = (m: RegExpExecArray, more = 0) => { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) + more), day = `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`; return m[4] ? `:${day}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}00` : `;VALUE=DATE:${day}` }
function dated(all: Record<string, Any>, db: string, prop: string) {
  const out: string[] = []
  for (const [id, r] of Object.entries(all)) {
    const m = r.parent === db && r.kind === 'row' && !r.trashed ? DAY.exec(String(r.props?.[prop] ?? '').split('/')[0]) : null; if (!m) continue
    const z = DAY.exec(String(r.props[prop]).split('/')[1] ?? ''), end = !z ? when(m, m[4] ? 3600_000 : 86400_000) : m[4] ? when(z[4] ? z : Object.assign([...z], { 4: '23', 5: '59' }) as any) : when(Object.assign([...z], { 4: undefined }) as any, 86400_000)
    out.push('BEGIN:VEVENT', `UID:${id}@homeleaf`, `DTSTAMP:${utc(r.updated)}`, 'DTSTART' + when(m), 'DTEND' + end, `SUMMARY:${say(`${r.icon && r.icon.length <= 20 ? r.icon + ' ' : ''}${r.title || 'Untitled'}`)}`, 'END:VEVENT')
  }
  return out
}
function calendar(name: string, inside: string[]) {
  // Lines may be at most 75 bytes, and must not be cut inside a letter.
  const fold = (l: string) => { let line = '', n = 0, all = ''; for (const c of l) { const b = Buffer.byteLength(c); if (n + b > 74) { all += line + '\r\n '; line = ''; n = 1 } line += c; n += b } return all + line }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pagebind//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${say(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', ...inside, 'END:VCALENDAR', ''].map(fold).join('\r\n')
}
/** A calendar view as an address other calendars can follow. Names and dates only. Null when the view is gone. */
export function sharedCalendar(doc: Y.Doc, page: string, view: string) {
  const all = pagesOf(doc), db = all[page], v = db?.views?.[view], date = db?.schema?.[v?.date]; if (!db || gone(all, page) || date?.type !== 'date') return null
  return calendar(db.title || 'Pagebind', dated(all, page, date.id))
}
/** Everything a space puts on its calendar, with a person's own linked events if they chose that. */
export function sharedAgenda(doc: Y.Doc, more: { id: string; title: string; start: string; end: string; place?: string; cal: string }[] = []) {
  const all = pagesOf(doc), dbs = Object.entries(all).filter(([id, p]) => p.kind === 'db' && p.cal?.prop && p.schema?.[p.cal.prop]?.type === 'date' && !gone(all, id)), t = (v: string) => v.length === 10 ? ';VALUE=DATE:' + v.replace(/-/g, '') : ':' + v.replace(/[-:Z]/g, '').slice(0, 13) + '00' + (v.endsWith('Z') ? 'Z' : '')
  return calendar(doc.getMap('meta').get('name') as string || 'Pagebind', [...dbs.flatMap(([id, p]) => dated(all, id, p.cal.prop)), ...more.flatMap(e => ['BEGIN:VEVENT', `UID:${createHash('sha256').update(e.cal + e.id + e.start).digest('hex').slice(0, 32)}@homeleaf`, `DTSTAMP:${utc(0)}`, 'DTSTART' + t(e.start), 'DTEND' + t(e.end), `SUMMARY:${say(e.title)}`, ...(e.place ? [`LOCATION:${say(e.place)}`] : []), 'END:VEVENT'])])
}
