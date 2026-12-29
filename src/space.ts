import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { ApiError, call, config, newId, setConfig, type Me, type Role } from './config'
import { del, get, keys, keysOf, pageState, put, setPageState } from './local'

// ---------------------------------------------------------------- shapes
export type PropType = 'text' | 'number' | 'select' | 'multi' | 'status' | 'date' | 'person' | 'files' | 'checkbox' | 'url' | 'email' | 'phone' | 'place' | 'formula' | 'relation' | 'rollup' | 'created' | 'createdBy' | 'edited' | 'editedBy' | 'button' | 'id'
export interface Option { id: string; name: string; color: string; /** Status only: how far along this is. */ group?: Stage }
export type Stage = 'todo' | 'doing' | 'done'
export type Calc = 'count' | 'filled' | 'sum' | 'avg' | 'min' | 'max' | 'done' | 'list'
export interface Prop {
  id: string; name: string; type: PropType; order: number; options?: Option[]
  /** Formula text, with properties written as {id}. */ formula?: string
  /** Relation: the database it points to. The paired property on the other side only reads this one, so the two can never disagree. */ to?: string; pair?: string; reverse?: boolean; one?: boolean
  /** Rollup: look through this relation, at this property. */ via?: string; of?: string; calc?: Calc
  actions?: Action[]
  /** Numbers and dates: how to write them. For numbers, also the most a bar or a rating goes up to. */ format?: string; max?: number
  /** Dates: also ask for a time of day, and when to remind people. */ time?: boolean; remind?: string; /** Dates: can run to another date. */ range?: boolean; /** IDs: what stands before the number. */ prefix?: string; /** On an item's own page: only when filled in, or not at all. */ show?: 'filled' | 'never'
}
export interface FileRef { name: string; url: string }
export interface Place { name: string; lat?: number; lng?: number }
/** One thing a button or an automation does. */
export interface Action { id: string; do: 'add' | 'set' | 'page' | 'open' | 'text'; db?: string; title?: string; props?: Record<string, any>; prop?: string; value?: any; template?: string; page?: string; text?: string }
export interface Auto { id: string; name: string; off?: boolean; on: 'added' | 'changed' | 'day' | 'week' | 'month'; prop?: string; to?: any; at?: number; actions: Action[] }
export type ViewType = 'table' | 'board' | 'timeline' | 'calendar' | 'list' | 'gallery' | 'chart' | 'form' | 'map' | 'dashboard' | 'feed'
export interface Filter { prop: string; op: 'is' | 'not' | 'has' | 'empty' | 'filled' | 'more' | 'less' | 'today' | 'past' | 'next' | 'last' | 'week' | 'month' | 'current'; value?: any; /** Brought in without what it looks for, so the page asks. */ ask?: boolean }
export interface ChartSpec { kind: 'bar' | 'line' | 'share'; x?: string; y?: string; calc?: 'count' | 'sum' | 'avg'; by?: 'day' | 'week' | 'month' }
export interface Widget { id: string; kind: 'number' | 'chart' | 'view'; title: string; db: string; wide?: boolean; view?: string; chart?: ChartSpec; calc?: 'count' | 'sum' | 'avg' | 'done'; of?: string; filters?: Filter[] }
export interface Sort { prop: string; desc?: boolean }
export interface View {
  id: string; name: string; type: ViewType; order: number; /** An emoji or a picture. */ icon?: string; /** On a page: without the name of the database above it. */ untitled?: boolean; filters?: Filter[]; /** Match any filter, not all of them. */ any?: boolean; /** The old single sort. Read through sortsOf. */ sort?: Sort; sorts?: Sort[]; group?: string; date?: string; hidden?: string[]
  end?: string; dep?: string; zoom?: 'day' | 'week' | 'month'; push?: boolean; place?: string; flat?: boolean; /** Groups folded away. */ shut?: string[]; /** Leave out groups with nothing in them. */ full?: boolean
  /** Groups of dates: how long each covers, and of numbers: how far each reaches. */ by?: 'near' | 'day' | 'week' | 'month' | 'year'; step?: number; /** Groups that follow a value, such as a date, the other way round. */ turn?: boolean; /** Boards: rows of cards, one for each value of this property too. */ lane?: string; /** Boards: no colour behind the columns. */ bare?: boolean
  /** Cards: what they show at the top (none, cover, text, or a files property), and how big they are. */ card?: string; size?: 's' | 'l'; /** Show the whole picture, not a part that fills the space. */ fit?: boolean; /** Tables: long text on several lines, and lines between columns. */ wrap?: boolean; lines?: boolean; /** Calendars: a week at a time. */ span?: 'week'
  widths?: Record<string, number>; calcs?: Record<string, string>; hues?: { id: string; color: string; filters: Filter[] }[]; /** Where rows open: beside, in the middle, or as a page. */ open?: 'page' | 'centre'
  chart?: ChartSpec; intro?: string; required?: string[]; widgets?: Widget[]
  /** Belongs to one linked database on some page, and only shows there. */ own?: string
}
export interface Page {
  id: string; kind: 'page' | 'db' | 'row' | 'template' | 'synced'; title: string; icon: string; cover: string; /** How far down the cover is shown, in percent. The middle if not set. */ coverY?: number; credit?: { name: string; url: string }; parent: string | null; order: number
  created: number; updated: number; /** Who made this, and who changed it last. Missing on anything from before this was kept. */ by?: string; editor?: string; rev?: string; links?: string[]; trashed?: number; /** In the trash: where its line was in the page it belongs to, so it can go back there. */ spot?: { after?: string; db?: true; own?: string }
  /** How the page is laid out, and whether it is protected from changes by accident. */ wide?: boolean; small?: boolean; font?: 'serif' | 'mono'; locked?: boolean
  /** The last time this was given to someone, and people mentioned in its text. Their inboxes read these. */ asked?: { to: string; by: string; at: number }; dated?: { by: string; at: number }; called?: Record<string, { by: string; at: number }>; /** Reminders written in its text: when, and for whom. */ alarms?: [when: string, who: string][]
  /** Rows: finishing this one makes the next, with this date moved on. */ repeat?: { prop: string; every: 'day' | 'workday' | 'week' | 'month'; n: number; day?: number }
  /** A copy to suggest changes in: of which page, when it was handed in, and the blocks already decided on. */ draft?: { of: string; sent?: number; done?: string[] }
  /** Rows: the row this one is a part of. */ sub?: string
  /** Databases: a line or two under the name, and the template every new item starts from. */ about?: string; start?: string; /** Databases: shown on the space's calendar, by one of its dates. */ cal?: { prop: string; color: string; /** Properties each event shows. */ show?: string[]; /** Colour events by this property's options. */ by?: string }
  /** Databases: automations, and the sprint database that belongs to this one. */ autos?: Auto[]; sprint?: { db: string; prop: string; start: string; end: string; done: string }; /** Databases: the highest number given out for each ID property, so none is used twice. */ ids?: Record<string, number>
  props: Record<string, any>; schema: Record<string, Prop>; views: Record<string, View>
}
export interface Person { id: string; name: string; color: string; /** An emoji, or a small picture as a data address. */ face?: string; /** When the look was last changed. */ at?: number }
/** Something said about a page. */
export interface Note { id: string; page: string; by: string; at: number; text: string; edited?: number }
export interface Snap { name: string; /** The space's own colour and emoji, or empty. */ color: string; icon: string; ready: boolean; pages: Record<string, Page>; people: Record<string, Person>; /** This person's starred pages, in order. */ stars: string[]; notes: Note[] }

export const COLORS = ['gray', 'blue', 'green', 'amber', 'red', 'purple', 'teal', 'pink', 'orange', 'brown']
/** What every new status starts with. */
const hex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : ''
export const statusOptions = (): Option[] => ([['To do', 'gray', 'todo'], ['In progress', 'amber', 'doing'], ['Done', 'green', 'done']] as const).map(([name, color, group]) => ({ id: newId(), name, color, group }))
export const PEOPLE = ['#2452d6', '#b4431f', '#17724a', '#8a3fb5', '#a8315f', '#0f6f7c', '#7a5a00', '#5b5f6b']
export const colorFor = (id: string) => PEOPLE[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PEOPLE.length]

// ---------------------------------------------------------------- connection
export type Status = 'local' | 'connecting' | 'online' | 'offline' | 'signedout'
let status: Status = 'local', socket: HocuspocusProviderWebsocket | null = null
const statusSubs = new Set<() => void>()
const setStatus = (s: Status) => { if (s !== status) { status = s; statusSubs.forEach(f => f()) } }
export const useStatus = () => useSyncExternalStore(f => (statusSubs.add(f), () => statusSubs.delete(f)), () => status)
export const spaces = new Map<string, Space>()
/** Redraws when any space arrives, or changes its name or looks. */
export const useSpaces = () => useSyncExternalStore(f => { const off = [...spaces.values()].map(s => s.subscribe(f)); statusSubs.add(f); return () => { off.forEach(o => o()); statusSubs.delete(f) } }, () => [...spaces.values()].map(s => [s.id, s.snap.name, s.snap.color, s.snap.icon].join()).join())

const provider = (name: string, document: Y.Doc, more: object = {}) => {
  if (!socket || !config.server) return null
  const p = new HocuspocusProvider({ websocketProvider: socket, name, document, token: () => config.server?.token ?? '', ...more })
  p.attach()
  return p
}

/** Open (or re-open) the link to the server, then line up which spaces this person can see. */
export async function connect() {
  disconnect()
  if (!config.server) return setStatus('local')
  setStatus('connecting')
  const s = (socket = new HocuspocusProviderWebsocket({
    url: config.server.url.replace(/^http/, 'ws') + 'sync', maxDelay: 15_000,
    onStatus: ({ status: st }) => { if (socket !== s) return; if (st === 'connected') void refresh(); else if (status !== 'signedout') setStatus(st === 'connecting' && status !== 'offline' ? 'connecting' : 'offline') },
  }))
  for (const sp of spaces.values()) sp.link()
  if (!navigator.onLine) setStatus('offline')
}
export function disconnect() {
  for (const sp of spaces.values()) sp.unlink()
  socket?.destroy(); socket = null
}
let refreshing: Promise<void> | null = null
export const refresh = () => (refreshing ??= doRefresh().finally(() => (refreshing = null)))
async function doRefresh() {
  try {
    const { user } = await call<{ user: Me }>('GET', 'me')
    let mine = await call<{ id: string; role: Role }[]>('GET', 'spaces')
    for (const local of config.spaces) {
      if (mine.some(m => m.id === local.id)) continue
      try {
        await call('POST', 'spaces', { id: local.id })
        // The server did not have this space: it is new, or the server was reset. Send it everything.
        await spaces.get(local.id)?.markAllUnsent()
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 403) throw e
        await forget(local.id) // access was taken away
      }
    }
    mine = await call('GET', 'spaces')
    if (!mine.length) { const id = newId(); await call('POST', 'spaces', { id }); mine = [{ id, role: 'owner' }]; setConfig({ me: user, spaces: [{ id, role: 'owner', remote: true }] }); (await open(id)).seed('Home') }
    setConfig({ me: user, spaces: mine.map(m => ({ ...m, remote: true })) })
    for (const m of mine) (await open(m.id)).link()
    setStatus('online')
    void sendFiles()
    for (const sp of spaces.values()) sp.catchUp()
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) { setStatus('signedout'); socket?.disconnect() } else setStatus('offline')
  }
}
export async function open(id: string) {
  let s = spaces.get(id)
  if (!s) { s = new Space(id); spaces.set(id, s); statusSubs.forEach(f => f()) }
  await s.loaded
  return s
}
async function forget(id: string) {
  const s = spaces.get(id)
  if (s) { s.unlink(); for (const p of Object.keys(s.snap.pages)) { indexedDB.deleteDatabase(`hl:${id}:${p}`); pageState.delete(p); void del('pages', p); void dropVersions(p) } await s.idb?.clearData(); spaces.delete(id) }
  for (const k of ['files', 'uploads'] as const) for (const f of await keys(k)) if (String(f).startsWith(id + '/')) await del(k, f)
  setConfig({ spaces: config.spaces.filter(x => x.id !== id) })
}
export const unsent = () => [...spaces.values()].reduce((n, s) => n + Object.keys(s.snap.pages).filter(p => pageState.get(p)?.dirty).length, 0)

/** Remove every trace of the workspace from this browser. */
export async function wipe() {
  disconnect()
  for (const g of config.gone ?? []) await open(g.id)
  for (const id of [...spaces.keys()]) await forget(id)
  for (const s of ['files', 'uploads', 'pages', 'versions'] as const) for (const k of await keys(s)) await del(s, k)
  localStorage.removeItem('homeleaf')
}

// ---------------------------------------------------------------- attachments
const urls = new Map<string, string>()
/** For visitors with a public link: where that link's files are. */
let shared = ''; export const filesFrom = (url: string) => { shared = url }
export async function addFile(space: string, file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Files can be up to 25 MB.')
  const k = `${space}/${newId()}`
  await put('files', k, file); await put('uploads', k, 1)
  void sendFiles()
  return 'hl-file:' + k
}
/** A file for a space that is only in memory. */
export const holdFile = (space: string, file: File) => { const k = `${space}/${newId()}`; urls.set(k, URL.createObjectURL(file)); return 'hl-file:' + k }
export async function fileUrl(ref: string) {
  if (!ref.startsWith('hl-file:')) return ref
  const k = ref.slice(8); if (urls.has(k)) return urls.get(k)!
  if (shared) return shared + k.split('/')[1]
  const u = URL.createObjectURL(await fileBlob(ref)); urls.set(k, u); return u
}
export async function fileBlob(ref: string) {
  const k = ref.slice(8); let b = await get<Blob>('files', k)
  if (!b) { b = await call<Blob>('GET', 'files/' + k); await put('files', k, b) }
  return b
}
let sending = false
async function sendFiles() {
  if (sending || !config.server) return
  sending = true
  try { for (const k of await keys('uploads')) { const b = await get<Blob>('files', k); if (b) await call('PUT', 'files/' + k, b); await del('uploads', k) } }
  catch { /* stays queued until the next connection */ } finally { sending = false }
}

// ---------------------------------------------------------------- page text
export interface OpenPage { doc: Y.Doc; provider: HocuspocusProvider | null; ready: Promise<void>; users: number; idb?: IndexeddbPersistence; settle: () => void }

/** Plain text and page links, read straight from the stored document. */
export function scan(f: Y.XmlFragment, all = false) {
  const links = new Set<string>(), names = new Set<string>(), alarms: [string, string][] = []; let text = ''
  const walk = (n: any) => {
    if (n instanceof Y.XmlText) { for (const d of n.toDelta()) if (typeof d.insert === 'string') text += d.insert; return }
    if (n instanceof Y.XmlElement) { if (n.nodeName === 'bookmark') text += ` ${n.getAttribute('title') ?? ''} ${n.getAttribute('url') ?? ''} `; if (n.nodeName === 'tab') text += ' ' + (n.getAttribute('name') ?? '') + ' '; const p = n.getAttribute('page'), x = n.getAttribute('tex'); if (p) links.add(p); if (x) text += x; if (n.nodeName === 'mention' && n.getAttribute('remind')) alarms.push([n.getAttribute('text') ?? '', n.getAttribute('remind')!]); if (n.nodeName === 'mention' && n.getAttribute('kind') === 'person') names.add(n.getAttribute('text') ?? ''); if (n.nodeName === 'blockContainer' && text) text += ' ' }
    n.toArray().forEach(walk)
  }
  walk(f)
  return { text: all ? text : text.slice(0, 20_000), alarms, links: [...links].sort(), names: [...names].filter(Boolean) }
}

// ---------------------------------------------------------------- older versions of a page's text
/** One version covers the changes of ten minutes. After that the next change starts a new one. */
const STRETCH = 10 * 60_000, KEEP = 60
export interface Version { at: number; by?: string; text: string; data: Uint8Array }
export const versionsOf = async (page: string) => (await keysOf('versions', page + '|')).sort().reverse()
export const version = (key: string) => get<Version>('versions', key)
const lastText = new Map<string, { key: string; at: number; text: string }>(), dropVersions = async (p: string) => { lastText.delete(p); for (const k of await keysOf('versions', p + '|')) await del('versions', k) }
const queue = new Map<string, Promise<void>>()
/** Remember what a page says now, if it says something new. Done one at a time for each page. */
export function keepVersion(page: string, doc: Y.Doc, at = Date.now(), fresh = false) {
  const job = async () => {
    const body = doc.getXmlFragment('body').toString(); let last = lastText.get(page)
    if (!last) { const k = (await versionsOf(page))[0], v = k && await version(k); if (k && v) last = { key: k, at: v.at, text: v.text } }
    if (last && last.text === body) { lastText.set(page, last); return }
    if (!doc.getXmlFragment('body').length) return
    const now = Math.max(at, last ? last.at + 1 : 0), same = last && !fresh && now - Number(last.key.split('|')[1]) < STRETCH, key = same ? last!.key : `${page}|${String(now).padStart(15, '0')}`
    await put('versions', key, { at: now, by: config.me?.name, text: body, data: Y.encodeStateAsUpdate(doc) } satisfies Version); lastText.set(page, { key, at: now, text: body })
    if (!same) for (const k of (await versionsOf(page)).slice(KEEP)) await del('versions', k)
  }
  const next = (queue.get(page) ?? Promise.resolve()).then(job).catch(() => {}); queue.set(page, next); return next
}

// ---------------------------------------------------------------- one space
export class Space {
  doc = new Y.Doc()
  meta = this.doc.getMap<any>('meta')
  pages = this.doc.getMap<Y.Map<any>>('pages')
  people = this.doc.getMap<Person>('people')
  notes = this.doc.getMap<Note>('notes')
  idb?: IndexeddbPersistence
  provider: HocuspocusProvider | null = null
  loaded: Promise<void>
  snap: Snap = { name: '', color: '', icon: '', ready: false, pages: {}, people: {}, stars: [], notes: [] }
  undo = new Y.UndoManager([this.pages, this.meta], { captureTimeout: 300 })
  private subs = new Set<() => void>()
  private openPages = new Map<string, OpenPage>()

  /** guest: a space someone shared with a link. It is only looked at, and nothing of it is kept on this device. */
  constructor(public id: string, public guest?: { data: Uint8Array; text: (page: string) => Promise<Uint8Array>; /** Being filled in, only in memory. */ open?: boolean }) {
    if (guest) { Y.applyUpdate(this.doc, guest.data); this.loaded = Promise.resolve(); this.rebuild() }
    else { const idb = this.idb = new IndexeddbPersistence('hl:' + id, this.doc); this.loaded = idb.whenSynced.then(() => { this.rebuild(); this.introduce() }) }
    this.pages.observeDeep(ev => {
      const ids = new Set<string>()
      for (const e of ev) if (e.path.length) ids.add(String(e.path[0])); else e.changes.keys.forEach((_, k) => ids.add(k))
      this.rebuild(ids); this.catchUp()
    })
    this.meta.observe(() => this.rebuild(new Set())); this.people.observe(() => this.rebuild(new Set())); this.notes.observe(() => this.rebuild(new Set()))
    this.doc.on('afterTransaction', tr => { for (const [k, t] of this.doc.share) if (k.startsWith('threads:') && tr.changedParentTypes.has(t)) return this.rebuild(new Set()) })
  }
  private rebuild(ids?: Set<string>) {
    const pages = ids ? { ...this.snap.pages } : {}
    for (const id of ids ?? this.pages.keys()) {
      const m = this.pages.get(id)
      if (!m) { delete pages[id]; continue }
      const j = m.toJSON()
      pages[id] = { icon: '', cover: '', parent: null, order: 0, created: 0, updated: 0, ...j, id, title: j.title ?? '', kind: j.kind ?? 'page', props: j.props ?? {}, schema: j.schema ?? {}, views: j.views ?? {} }
    }
    this.snap = { name: this.meta.get('name') ?? 'Untitled space', color: hex(this.meta.get('color')), icon: this.meta.get('icon') ?? '', ready: true, pages, people: this.people.toJSON() as any, stars: this.readStars(pages), notes: [...this.notes.values()].sort((a, b) => a.at - b.at) }
    this.subs.forEach(f => f())
    if (!this.readOnly && !this.numbering && Object.values(pages).some(p => p.kind === 'db' && Object.values(p.schema).some(x => x.type === 'id'))) this.numbering = setTimeout(() => { this.numbering = undefined; void this.loaded.then(() => this.number()) }, 150)
  }
  private numbering?: ReturnType<typeof setTimeout>
  /** Give rows without a number the next one. Two devices that were apart may have given out the same one: the older row keeps it. */
  private number() {
    if (this.readOnly) return
    const todo: [db: string, prop: string, top: number, rows: [string, number][]][] = []
    for (const db of Object.values(this.snap.pages)) for (const p of db.kind === 'db' ? Object.values(db.schema) : []) if (p.type === 'id') {
      const rows = Object.values(this.snap.pages).filter(r => r.parent === db.id && r.kind === 'row').sort((a, b) => a.created - b.created || a.order - b.order || (a.id < b.id ? -1 : 1)), used = new Set<number>(), left: Page[] = []
      for (const r of rows) { const n = r.props[p.id]; if (Number.isInteger(n) && n > 0 && !used.has(n)) used.add(n); else left.push(r) }
      let top = Math.max(db.ids?.[p.id] ?? 0, ...used); const from = top, out = left.map((r): [string, number] => [r.id, ++top]); if (out.length || from > (db.ids?.[p.id] ?? 0)) todo.push([db.id, p.id, top, out])
    }
    if (todo.length) this.doc.transact(() => { for (const [db, prop, top, rows] of todo) { for (const [r, n] of rows) (this.pages.get(r)?.get('props') as Y.Map<any> | undefined)?.set(prop, n); this.pages.get(db)?.set('ids', { ...this.snap.pages[db].ids, [prop]: top }) } }, 'number') // not something to undo
  }
  private readStars(pages: Record<string, Page>) {
    if (this.readOnly) return (config.stars ?? []).filter(i => pages[i.split('//')[0]])
    const start = `star:${config.me?.id}:`; return [...this.meta.entries()].filter(([k]) => k.startsWith(start)).sort((a, b) => a[1] - b[1]).map(([k]) => k.slice(start.length)).filter(i => { const [p, v] = i.split('//v-'); return pages[p] && (!v || pages[p].views[v.split('@')[0]]) })
  }
  star(id: string) {
    const on = this.snap.stars.includes(id)
    if (this.readOnly) { setConfig({ stars: on ? config.stars?.filter(i => i !== id) : [...(config.stars ?? []), id] }); this.rebuild(new Set()) }
    else { const k = `star:${config.me?.id}:${id}`; this.doc.transact(() => on ? this.meta.delete(k) : this.meta.set(k, Date.now()), 'star') }
  }
  /** Comments fixed to a piece of a page's text. They live with the page list, so they reach every device at once. */
  threads(page: string) { return this.doc.getMap<any>('threads:' + page) }
  say(page: string, text: string) { const id = newId(); if (config.me) this.edit(() => this.notes.set(id, { id, page, by: config.me!.id, at: Date.now(), text })) }
  subscribe = (f: () => void) => (this.subs.add(f), () => void this.subs.delete(f))
  /** True when this device has everything the server has, or there is no server. */
  get current() { return status === 'local' || (status === 'online' && !!this.provider?.isSynced) }
  get readOnly() { return this.guest ? !this.guest.open : config.spaces.find(s => s.id === this.id)?.role === 'viewer' }
  introduce() {
    const me = config.me; if (!me || this.readOnly) return
    const was = this.people.get(me.id)
    if (!was && config.server && !this.provider?.isSynced) return // the server may know this person already, and a blank entry could replace theirs
    if (was?.at && was.at > (config.face?.at ?? 0)) setConfig({ face: { face: was.face ?? '', color: was.color, at: was.at } }) // changed on another device
    const f = config.face, now: Person = { id: me.id, name: me.name, color: f?.color ?? colorFor(me.id), ...(f && { at: f.at, ...(f.face && { face: f.face }) }) }
    if (!was || was.name !== now.name || was.color !== now.color || was.face !== now.face || was.at !== now.at) this.people.set(me.id, now)
  }

  // ---- link to the server
  link() {
    if (!socket || !config.server) return
    if (!config.spaces.find(s => s.id === this.id)?.remote) return
    if (!this.provider) this.provider = provider('space:' + this.id, this.doc, { onSynced: () => { this.introduce(); this.catchUp() } })
    for (const [id, o] of this.openPages) if (!o.provider) this.attach(id, o)
  }
  unlink() {
    this.provider?.destroy(); this.provider = null
    for (const o of this.openPages.values()) { o.provider?.destroy(); o.provider = null }
  }
  async markAllUnsent() { for (const p of Object.keys(this.snap.pages)) setPageState(p, { dirty: true }); setConfig({ spaces: config.spaces.map(s => (s.id === this.id ? { ...s, remote: true } : s)) }) }

  private attach(id: string, o: OpenPage) { if (!o.provider) o.provider = provider(`page:${this.id}:${id}`, o.doc, { onSynced: o.settle, onUnsyncedChanges: o.settle }) }
  openPage(id: string): OpenPage {
    let o = this.openPages.get(id)
    if (o) { o.users++; return o }
    if (this.guest) { const doc = new Y.Doc(); this.openPages.set(id, o = { doc, provider: null, users: 1, settle: () => {}, ready: this.guest.text(id).then(d => Y.applyUpdate(doc, d), () => {}) }); return o }
    const doc = new Y.Doc(), idb = new IndexeddbPersistence(`hl:${this.id}:${id}`, doc), frag = doc.getXmlFragment('body')
    let later: ReturnType<typeof setTimeout> | undefined; const remember = () => { clearTimeout(later); later = setTimeout(() => void keepVersion(id, doc), 1500) }
    let timer: ReturnType<typeof setTimeout> | undefined
    // Announce a new revision only after the server holds the text, so other devices never fetch too early.
    const settle = () => {
      const p = o!.provider; if (!p?.isSynced || p.unsyncedChanges > 0) return
      const st = pageState.get(id), m = this.pages.get(id)
      if (st?.dirty && !this.readOnly && m) { const rev = newId(); setPageState(id, { dirty: false, rev, text: scan(frag).text }); this.doc.transact(() => m.set('rev', rev), 'sync') }
      else if (st?.rev !== m?.get('rev')) setPageState(id, { rev: m?.get('rev'), text: scan(frag).text })
    }
    o = { doc, idb, provider: null, users: 1, settle, ready: idb.whenSynced.then(() => {}) }
    void idb.whenSynced.then(() => { if (frag.length) void keepVersion(id, doc, this.snap.pages[id]?.updated) })
    doc.on('update', (_u, origin) => {
      if (origin !== idb) remember()
      if (origin === idb || origin === o!.provider) return
      if (!pageState.get(id)?.dirty) setPageState(id, { dirty: true })
      clearTimeout(timer)
      timer = setTimeout(() => {
        const { text, links, names, alarms } = scan(frag), m = this.pages.get(id)
        setPageState(id, { text })
        if (m) this.doc.transact(() => { this.stamp(m); if (JSON.stringify(m.get('links') ?? []) !== JSON.stringify(links)) m.set('links', links); if (JSON.stringify(m.get('alarms') ?? []) !== JSON.stringify(alarms)) m.set('alarms', alarms); const was = m.get('called') ?? {}; if (config.me && names.join() !== Object.keys(was).join()) m.set('called', Object.fromEntries(names.map(n => [n, was[n] ?? { by: config.me!.id, at: Date.now() }]))) }, 'sync')
        settle()
      }, 700)
    })
    this.openPages.set(id, o)
    void o.ready.then(() => { if (this.openPages.get(id) === o && this.provider) this.attach(id, o!) })
    return o
  }
  closePage(id: string) {
    const o = this.openPages.get(id); if (!o || --o.users > 0 || this.guest) return // a guest's pages are nowhere else
    // Wait a moment: the last edits still have to be indexed and sent, and the page may be reopened.
    setTimeout(() => { if (o.users > 0 || this.openPages.get(id) !== o) return; this.openPages.delete(id); o.provider?.destroy(); void o.idb?.destroy(); o.doc.destroy() }, 2500)
  }

  /** Fetch or send the text of pages that are not open, a few at a time, so everything is available offline. */
  private busy = 0
  catchUp() {
    if (status !== 'online' || !this.provider?.isSynced) return
    const need = Object.values(this.snap.pages).filter(p => !this.openPages.has(p.id) && (pageState.get(p.id)?.dirty || (p.rev && p.rev !== pageState.get(p.id)?.rev)))
    for (const p of need) {
      if (this.busy >= 4) return
      this.busy++
      const o = this.openPage(p.id), t = Date.now()
      const poll = setInterval(() => {
        const st = pageState.get(p.id), done = o.provider?.isSynced && !st?.dirty && st?.rev === this.pages.get(p.id)?.get('rev')
        if (!done && Date.now() - t < 20_000 && status === 'online') return
        clearInterval(poll); this.busy--; this.closePage(p.id); if (done) this.catchUp()
      }, 120)
    }
  }

  // ---- changes
  private stamp(m?: Y.Map<any>) { m?.set('updated', Date.now()); if (config.me) m?.set('editor', config.me.id) }
  /** Put back an older version of a page's text. What is there now is kept as a version first. */
  async restoreText(id: string, data: Uint8Array) {
    const o = this.openPage(id); await o.ready
    try {
      await keepVersion(id, o.doc, undefined, true)
      const old = new Y.Doc(); Y.applyUpdate(old, data); const from = old.getXmlFragment('body'), body = o.doc.getXmlFragment('body')
      o.doc.transact(() => { body.delete(0, body.length); body.insert(0, from.toArray().map(x => (x as Y.XmlElement).clone())) })
      await keepVersion(id, o.doc, undefined, true)
    } finally { this.closePage(id) }
  }
  edit(f: () => void) { if (!this.readOnly) this.doc.transact(f) }
  /** Told about rows this person adds or changes here, so automations can answer. Changes made while quiet are not reported. */
  onLocal?: (e: { type: 'added' | 'changed'; row: string; prop?: string; now?: any }) => void
  quiet = 0
  private tell(e: Parameters<NonNullable<Space['onLocal']>>[0]) { if (!this.quiet && this.onLocal && !this.readOnly) queueMicrotask(() => this.onLocal?.(e)) }
  /** Its own colour and emoji. Empty takes one away. */
  dress(d: { color?: string; icon?: string }) { this.edit(() => { for (const [k, v] of Object.entries(d)) if (v) this.meta.set(k, v); else this.meta.delete(k) }) }
  rename(name: string) { this.edit(() => this.meta.set('name', name)) }
  siblings(parent: string | null) { return kids(this.snap, parent) }
  add(p: Partial<Page> & { parent: string | null }, id = newId()) {
    const last = Object.values(this.snap.pages).filter(x => x.parent === p.parent).reduce((m, x) => Math.max(m, x.order), 0)
    this.edit(() => {
      const m = new Y.Map<any>(), t = Date.now()
      const { props, schema, views, ...rest } = p
      for (const [k, v] of Object.entries({ kind: 'page', title: '', order: last + 1, created: t, updated: t, ...(config.me && { by: config.me.id, editor: config.me.id }), ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) })) m.set(k, v)
      m.set('props', new Y.Map(Object.entries(props ?? {})))
      if (rest.kind === 'db' || views) { m.set('schema', new Y.Map(Object.entries(schema ?? {}))); m.set('views', new Y.Map(Object.entries(views ?? {}))) }
      this.pages.set(id, m)
    })
    if (p.kind === 'row') this.tell({ type: 'added', row: id })
    return id
  }
  addDatabase(parent: string | null, title = '') {
    const [st, who, due] = [newId(), newId(), newId()], [t, b] = [newId(), newId()]
    return this.add({
      parent, kind: 'db', title,
      schema: {
        [st]: { id: st, name: 'Status', type: 'status', order: 1, options: statusOptions() },
        [who]: { id: who, name: 'Who', type: 'person', order: 2 }, [due]: { id: due, name: 'Due', type: 'date', order: 3 },
      },
      views: { [t]: { id: t, name: 'Table', type: 'table', order: 1 }, [b]: { id: b, name: 'Board', type: 'board', order: 2, group: st } },
    })
  }
  set(id: string, p: Partial<Page>) { this.edit(() => { const m = this.pages.get(id); if (!m) return; for (const [k, v] of Object.entries(p)) if (v === undefined) m.delete(k); else m.set(k, v); this.stamp(m) }) }
  private inner(id: string, key: 'props' | 'schema' | 'views', k: string, v: any) { this.edit(() => { const m = this.pages.get(id)?.get(key) as Y.Map<any> | undefined; if (v === undefined) m?.delete(k); else m?.set(k, v) }) }
  setProp(row: string, prop: string, v: any) {
    if (v === '' || v === null || (Array.isArray(v) && !v.length)) v = undefined
    const pages = this.snap.pages, r = pages[row], p = pages[r?.parent ?? '']?.schema[prop], same = JSON.stringify(r?.props[prop]) === JSON.stringify(v)
    if (!r || (same && !p?.reverse)) return
    this.edit(() => {
      if (p?.type === 'relation' && p.reverse && p.pair) {
        const want = new Set<string>(v ?? []), one = pages[p.to!]?.schema[p.pair]?.one
        for (const x of Object.values(pages)) if (x.parent === p.to && x.kind === 'row') {
          const has: string[] = x.props[p.pair] ?? []
          if (has.includes(row) !== want.has(x.id)) { const next = want.has(x.id) ? (one ? [row] : [...has, row]) : has.filter(i => i !== row); this.inner(x.id, 'props', p.pair, next.length ? next : undefined) }
        }
      } else this.inner(row, 'props', prop, v)
      if (p?.type === 'date' && v && p.remind && config.me) this.pages.get(row)?.set('dated', { by: config.me.id, at: Date.now() })
      if (p?.type === 'person' && v && config.me) this.pages.get(row)?.set('asked', { to: v, by: config.me.id, at: Date.now() })
      this.stamp(this.pages.get(row))
    })
    this.tell({ type: 'changed', row, prop, now: v })
  }
  setSchema(db: string, p: Prop) { this.inner(db, 'schema', p.id, p) }
  /** Removing one side of a relation removes the other. */
  dropSchema(db: string, id: string, alone = false) { const p = this.snap.pages[db]?.schema[id]; this.edit(() => { this.inner(db, 'schema', id, undefined); if (!alone && p?.type === 'relation' && p.pair && p.to) this.inner(p.to, 'schema', p.pair, undefined) }) }
  setView(db: string, v: View) { this.inner(db, 'views', v.id, v) }
  dropView(db: string, id: string) { this.inner(db, 'views', id, undefined) }
  under(id: string, top: string | null) { const seen = new Set<string>(); for (let p: string | null = id; p && !seen.has(p); p = this.snap.pages[p]?.parent ?? null) { if (p === top) return true; seen.add(p) } return false }
  /** Put a page before or after another, or inside it. */
  move(id: string, target: string, where: 'before' | 'after' | 'inside') {
    const t = this.snap.pages[target]; if (!t || this.under(target, id)) return
    if (where === 'inside') return this.set(id, { parent: target, order: Math.max(0, ...this.siblings(target).map(p => p.order)) + 1 })
    const sib = this.siblings(t.parent).filter(p => p.id !== id), i = sib.findIndex(p => p.id === target) + (where === 'after' ? 1 : 0)
    const a = sib[i - 1]?.order, b = sib[i]?.order
    this.set(id, { parent: t.parent, order: a === undefined ? (b ?? 1) - 1 : b === undefined ? a + 1 : (a + b) / 2 })
  }
  /** Pages went from one page to another: each gives up its line in the text of the first and gets one in the second. */
  async rehome(ids: string[], from: (string | null)[], to: string | null) { for (const [i, id] of ids.entries()) if (from[i] !== to) { if (from[i]) await this.unline(from[i]!, id); if (to) await this.line(to, id) } }
  /** Changes the text of a page, open or not, once this device holds it or knows that it has none yet. */
  private async body(id: string, f: (b: Y.XmlFragment, doc: Y.Doc) => void) {
    const p = this.snap.pages[id]; if (!p || this.readOnly || !['page', 'row', 'template'].includes(p.kind) || Object.keys(p.views).length) return
    const o = this.openPage(id); try { await o.ready; const b = o.doc.getXmlFragment('body'); for (let i = 0; i < 30 && !b.length && p.rev; i++) await new Promise(r => setTimeout(r, 100)); if (b.length || !p.rev) o.doc.transact(() => f(b, o.doc)) } finally { this.closePage(id) }
  }
  /** Gives a page a line of its own in another page's text, unless it is on there already: at the end, or where it was before it went to the trash. */
  line(on: string, id: string, spot?: Page['spot']) {
    return this.body(on, b => {
      if (scan(b).links.includes(id)) return
      const box = new Y.XmlElement('blockContainer'), link = new Y.XmlElement(spot?.db ? 'database' : 'pageLink'); box.setAttribute('id', newId()); link.setAttribute('page', id); if (spot?.own) link.setAttribute('own', spot.own); box.insert(0, [link])
      if (!b.length) { const g = new Y.XmlElement('blockGroup'); g.insert(0, [box]); return b.insert(0, [g]) }
      const g = b.get(0) as Y.XmlElement, put = (n: any): boolean => { if (!(n instanceof Y.XmlElement)) return false; for (let i = 0; i < n.length; i++) { const c = n.get(i) as any; if (c instanceof Y.XmlElement && c.nodeName === 'blockContainer' && c.getAttribute('id') === spot!.after) { n.insert(i + 1, [box]); return true } if (put(c)) return true } return false }
      if (spot?.after === '') return g.insert(0, [box]); if (spot?.after && put(g)) return
      const last = g.length ? g.get(g.length - 1) as Y.XmlElement : undefined, only = last?.length === 1 ? last.get(0) as Y.XmlElement : undefined // an empty line at the end stays the end
      g.insert(g.length - (only?.nodeName === 'paragraph' && !scan(last as any).text.trim() && !scan(last as any).links.length ? 1 : 0), [box])
    })
  }
  /** Takes the lines of a page out of another page's text. Tells where the first of them was. */
  private async unline(on: string, id: string) {
    let spot: Page['spot']
    await this.body(on, b => {
      const walk = (n: any, top: boolean) => { if (!(n instanceof Y.XmlElement || n instanceof Y.XmlFragment)) return; for (let i = n.length - 1; i >= 0; i--) {
        const c = n.get(i) as any, k = c instanceof Y.XmlElement && c.nodeName === 'blockContainer' && c.length === 1 ? c.get(0) as Y.XmlElement : undefined
        if (!k || !SHOWS.includes(k.nodeName) || k.getAttribute('page') !== id) { walk(c, n === b); continue }
        spot = { after: i ? (n.get(i - 1) as Y.XmlElement).getAttribute?.('id') : top ? '' : undefined, ...(k.nodeName === 'database' && { db: true as const, own: k.getAttribute('own') || undefined }) }
        if (n.length > 1) n.delete(i, 1); else { c.delete(0, 1); c.insert(0, [new Y.XmlElement('paragraph')]) }
      } }; walk(b, false)
    })
    return spot
  }
  /** Every page inside another has a line in its text, and one in the trash has none. Puts right what was made or trashed without the text at hand. */
  async tidy(on: string) {
    const o = this.openPage(on)
    try {
      await o.ready; if (config.spaces.find(x => x.id === this.id)?.remote && !o.provider?.isSynced) return // others may have put it right already
      const s = this.snap, has = scan(o.doc.getXmlFragment('body')).links, all = shownBy(o.doc.getXmlFragment('body')); if (!s.pages[on] || inTrash(s, on)) return
      for (const k of kids(s, on)) if (!has.includes(k.id)) await this.line(on, k.id)
      for (const id of new Set(all)) if (s.pages[id]?.parent === on && s.pages[id].trashed) { const spot = await this.unline(on, id); if (spot) this.edit(() => this.pages.get(id)?.set('spot', spot)) }
    } finally { this.closePage(on) }
  }
  /** Put rows, in this order, just before or after another row. */
  place(ids: string[], target: string, after: boolean) {
    const t = this.snap.pages[target]; if (!t || ids.includes(target)) return
    const rest = this.siblings(t.parent).filter(p => !ids.includes(p.id)), i = rest.findIndex(p => p.id === target) + (after ? 1 : 0)
    const a = rest[i - 1]?.order ?? (rest[i]?.order ?? 1) - ids.length - 1, b = rest[i]?.order ?? a + ids.length + 1
    if (b - a > 1e-6) return this.edit(() => ids.forEach((id, n) => this.set(id, { order: a + (b - a) * (n + 1) / (ids.length + 1) })))
    this.edit(() => [...rest.slice(0, i).map(p => p.id), ...ids, ...rest.slice(i).map(p => p.id)].forEach((id, n) => this.pages.get(id)?.set('order', n + 1))) // no room left between the two
  }
  /** To the trash, and off the page it is on. */
  trash(id: string, spot?: Page['spot']) {
    const on = this.snap.pages[id]?.parent; this.set(id, { trashed: Date.now(), spot }); if (!on || this.snap.pages[on]?.kind === 'db') return
    void this.unline(on, id).then(at => { if (at && this.snap.pages[id]?.trashed) this.edit(() => this.pages.get(id)?.set('spot', at)) })
  }
  /** Out of the trash and back where it was, or in another page. */
  restore(id: string, to?: string | null) {
    const p = this.snap.pages[id]; if (!p) return; const on = to !== undefined ? to : p.parent && this.snap.pages[p.parent] && !inTrash(this.snap, p.parent) ? p.parent : null
    this.edit(() => { const m = this.pages.get(id); m?.delete('trashed'); m?.delete('spot'); if (on !== p.parent) m?.set('parent', on) })
    if (on && this.snap.pages[on]?.kind !== 'db') void this.line(on, id, on === p.parent ? p.spot : undefined)
  }
  erase(id: string) {
    const all = Object.keys(this.snap.pages).filter(p => this.under(p, id))
    this.edit(() => { all.forEach(p => { this.pages.delete(p); if (this.doc.share.has('threads:' + p)) this.threads(p).clear() }); for (const n of this.snap.notes) if (all.includes(n.page)) this.notes.delete(n.id) })
    for (const p of all) { indexedDB.deleteDatabase(`hl:${this.id}:${p}`); pageState.delete(p); void del('pages', p); void dropVersions(p) }
  }
  seed(name: string) { this.edit(() => this.meta.set('name', name)); this.introduce(); if (!Object.keys(this.snap.pages).length) return this.add({ parent: null, title: 'Welcome', icon: '🏡' }) }
}

/** Change how this person looks, in every space they can write in. */
export function setFace(f: { face?: string; color?: string }) { setConfig({ face: { face: config.face?.face ?? '', color: config.face?.color ?? colorFor(config.me?.id ?? ''), ...f, at: Date.now() } }); for (const s of spaces.values()) s.introduce() }
export async function setName(name: string) { if (!config.me || !name.trim()) return; name = name.trim(); if (config.server) await call('POST', 'name', { name }); setConfig({ me: { ...config.me, name } }); for (const s of spaces.values()) s.introduce() }

/** Someone who worked on this device alone has just signed in to an account. What they did so far becomes that account's. */
export function become(was: string, now: string) {
  const swap = (v: any): any => v === was ? now : v
  for (const s of spaces.values()) s.doc.transact(() => {
    for (const m of s.pages.values()) { for (const k of ['by', 'editor']) if (m.get(k) === was) m.set(k, now); const p = m.get('props') as Y.Map<any> | undefined; p?.forEach((v, k) => { if (v === was) p.set(k, swap(v)) }) }
    for (const n of [...s.notes.values()]) if (n.by === was) s.notes.set(n.id, { ...n, by: now })
    for (const [k, v] of [...s.meta.entries()]) if (k.startsWith(`star:${was}:`)) { s.meta.set(k.replace(was, now), v); s.meta.delete(k) }
    s.people.delete(was)
  }, 'become')
}
export const kids = (s: Snap, parent: string | null) => Object.values(s.pages).filter(p => !p.trashed && p.kind !== 'template' && p.kind !== 'synced' && (p.parent === parent || (parent === null && p.kind !== 'row' && p.parent && !s.pages[p.parent]))).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
export const inTrash = (s: Snap, id: string) => { const seen = new Set<string>(); for (let p: string | null = id; p && !seen.has(p); p = s.pages[p]?.parent ?? null) { if (s.pages[p]?.trashed) return true; seen.add(p) } return false }
const SHOWS = ['pageLink', 'database']
/** The pages and databases that have a line in a text, one for each line. */
export function shownBy(f: Y.XmlFragment) { const l: string[] = [], walk = (n: any) => { if (n instanceof Y.XmlElement && SHOWS.includes(n.nodeName) && n.getAttribute('page')) l.push(n.getAttribute('page')!); if (n instanceof Y.XmlElement || n instanceof Y.XmlFragment) n.toArray().forEach(walk) }; walk(f); return l }
/** The pages that a page's text shows or mentions, and those that have a line there, read from the text itself so that it is never out of date. Nothing until the text is there. */
export function usePlaced(s: Space, id: string) {
  const [now, setNow] = useState<{ id: string; has: Set<string>; lines: Set<string> }>()
  useEffect(() => {
    if (!id) return
    let live = true, was = '', f: Y.XmlFragment | undefined; const o = s.openPage(id)
    const read = () => { const l: string[] = [], walk = (n: any) => { if (!(n instanceof Y.XmlElement || n instanceof Y.XmlFragment)) return; if (n instanceof Y.XmlElement && n.getAttribute('page')) l.push(n.getAttribute('page')!); n.toArray().forEach(walk) }; walk(f); const own = shownBy(f!), k = l.sort().join() + '|' + [...own].sort().join(); if (k !== was) { was = k; setNow({ id, has: new Set(l), lines: new Set(own) }) } }
    void o.ready.then(() => { if (!live) return; f = o.doc.getXmlFragment('body'); was = '-'; read(); f.observeDeep(read) })
    return () => { live = false; f?.unobserveDeep(read); s.closePage(id) }
  }, [s, id])
  return now?.id === id ? now : undefined
}
export const useSnap = (s: Space) => useSyncExternalStore(s.subscribe, () => s.snap)

let turns = 0
/** Draws again when any of these spaces changes. The number is new each time. */
export const useTurns = (l: Space[]) => { const key = l.map(s => s.id).join(); return useSyncExternalStore(useCallback((f: () => void) => { const off = l.map(s => s.subscribe(() => { turns++; f() })); return () => off.forEach(o => o()) }, [key]), () => turns) }

/** Make a first space on this device, with no server. */
export async function startLocal(name: string) {
  const id = newId()
  setConfig({ me: { id: newId(), name }, spaces: [{ id, role: 'owner', remote: false }] })
  ;(await open(id)).seed('Home')
}
export async function addSpace(name: string) {
  const id = newId()
  setConfig({ spaces: [...config.spaces, { id, role: 'owner', remote: false }] })
  ;(await open(id)).seed(name)
  if (config.server) await refresh()
  return id
}
const KEEP_GONE = 30 * 864e5
/** Delete a space for everyone. With a server it waits there for 30 days, and without one it waits on this device. */
export async function dropSpace(id: string) {
  if (config.spaces.length < 2) throw new Error('This is your only space. Make another one first.')
  if (config.server) { await call('DELETE', 'spaces/' + id); return forget(id) }
  const s = await open(id); setConfig({ gone: [{ id, name: s.snap.name, at: Date.now() }, ...(config.gone ?? [])], spaces: config.spaces.filter(x => x.id !== id) }); s.unlink(); spaces.delete(id)
}
export async function leaveSpace(id: string) { await call('DELETE', `spaces/${id}/members/${config.me!.id}`); await forget(id) }
/** Spaces that can still be brought back: those kept on this device, and those on the server. */
export const goneSpaces = async () => [...(config.gone ?? []).map(g => ({ ...g, here: true })), ...(config.server ? (await call<{ id: string; name: string; at: number }[]>('GET', 'spaces/gone')).map(g => ({ ...g, here: false })) : [])]
export async function bringBack(id: string) {
  if (config.gone?.some(g => g.id === id)) { setConfig({ gone: config.gone.filter(g => g.id !== id), spaces: [...config.spaces, { id, role: 'owner', remote: false }] }); await open(id); if (config.server) await refresh() }
  else { await call('POST', `spaces/${id}/back`); await refresh(); await refresh() } // the first may already have been under way
}
/** Remove spaces from this device that were deleted long ago. */
export async function sweep() { for (const g of config.gone ?? []) if (Date.now() - g.at > KEEP_GONE) { await open(g.id); await forget(g.id); setConfig({ gone: config.gone!.filter(x => x.id !== g.id) }) } }
