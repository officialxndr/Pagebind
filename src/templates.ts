import * as Y from 'yjs'
import { cleanIcon } from './picture'
import { addFile, fileBlob, holdFile, inTrash, scan, Space, type Page, type PropType, type ViewType } from './space'
import { pageState } from './local'
import { newId } from './config'

/** A page and everything inside it, as one piece of plain data. Used to copy, to export and to share. */
export interface Bundle { homeleaf: 1; name: string; icon: string; about: string; root: string; pages: Partial<Page>[]; bodies: Record<string, string>; files?: Record<string, { name: string; type: string; data: string }> }
const FIELDS = ['kind', 'title', 'about', 'icon', 'cover', 'coverY', 'credit', 'parent', 'sub', 'order', 'props', 'schema', 'views', 'autos', 'sprint', 'start', 'cal', 'wide', 'small', 'font'] as const
/** Who made something and when. Kept when it moves house, not when it is copied. */
const PAST = ['created', 'updated', 'by', 'editor', 'locked', 'repeat', 'alarms', 'ids'] as const
const KINDS = ['page', 'db', 'row', 'template', 'synced']
const PROPS: PropType[] = ['text', 'number', 'select', 'multi', 'status', 'date', 'person', 'files', 'checkbox', 'url', 'email', 'phone', 'place', 'formula', 'relation', 'rollup', 'created', 'createdBy', 'edited', 'editedBy', 'button', 'id']
const VIEWS: ViewType[] = ['table', 'board', 'timeline', 'calendar', 'list', 'gallery', 'chart', 'form', 'map', 'dashboard', 'feed']

export const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const elements = (f: Y.XmlFragment, visit: (e: Y.XmlElement) => void) => { const walk = (n: any) => { if (n instanceof Y.XmlText) return; if (n instanceof Y.XmlElement) visit(n); n.toArray().forEach(walk) }; walk(f) }

/** Read a page's text as an update, waiting for the server if this device does not have the latest yet. */
async function textOf(space: Space, id: string) {
  const o = space.openPage(id)
  try {
    await o.ready
    for (let t = Date.now(); space.provider && space.current && !o.provider?.isSynced && space.snap.pages[id]?.rev && pageState.get(id)?.rev !== space.snap.pages[id]?.rev && !pageState.get(id)?.dirty && Date.now() - t < 6000;) await new Promise(r => setTimeout(r, 60))
    const seen: string[] = [], files: string[] = []
    elements(o.doc.getXmlFragment('body'), e => { const p = e.getAttribute('page'), u = e.getAttribute('url'); if (p) seen.push(p); if (u?.startsWith('hl-file:')) files.push(u) })
    return { update: Y.encodeStateAsUpdate(o.doc), seen, files }
  } finally { space.closePage(id) }
}
export async function copyBody(space: Space, from: string, to: string) {
  const { update } = await textOf(space, from), o = space.openPage(to); await o.ready
  Y.applyUpdate(o.doc, update, 'copy'); space.closePage(to) // the same update applied twice changes nothing, so two devices can both do this
}

export async function bundle(space: Space, root: string, embed: /** 'look': for a preview, with everything it shows but without copies of the files. */ boolean | 'look', about = '', whole = false): Promise<Bundle> {
  const s = space.snap.pages, want = Object.values(s).filter(p => space.under(p.id, root) && !p.draft && !p.trashed && !(p.id !== root && inTrash(space.snap, p.id))).map(p => p.id), out: Bundle = { homeleaf: 1, name: s[root].title || 'Untitled', icon: s[root].icon, about, root, pages: [], bodies: {} }, refs = new Set<string>()
  for (let i = 0; i < want.length; i++) {
    const p = s[want[i]], o: any = { id: p.id }; for (const f of FIELDS) if (p[f] !== undefined) o[f] = p[f]; if (whole) for (const f of PAST) if (p[f] !== undefined) o[f] = p[f]
    out.pages.push(o); const t = await textOf(space, p.id); out.bodies[p.id] = b64(t.update); t.files.forEach(f => refs.add(f))
    if (embed) { JSON.stringify([p.cover, p.props], (_, v) => { if (typeof v === 'string' && v.startsWith('hl-file:')) refs.add(v); return v }); for (const x of t.seen) if (s[x]?.kind === 'synced' && !want.includes(x)) want.push(x) }
    if (embed === 'look') for (const x of t.seen) if (s[x]?.kind === 'db' && !want.includes(x)) want.push(x, ...Object.values(s).filter(r => r.parent === x && r.kind === 'row' && !r.trashed).slice(0, 40).map(r => r.id))
  }
  if (embed === true) {
    out.files = {}; let size = 0
    for (const r of refs) { const b = await fileBlob(r); size += b.size; if (size > (whole ? 200e6 : 15e6)) throw new Error(whole ? 'This has more than 200 MB of files in it, which is too much to move at once. Move the pages inside it one by one.' : 'This has more than 15 MB of files in it, which is too much for one template.'); out.files[r] = { name: 'file', type: b.type, data: b64(new Uint8Array(await b.arrayBuffer())) } }
  }
  return out
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
/** Keep only what the app knows, since a template file can come from anywhere. */
function clean(b: any, whole = false): Bundle {
  if (b?.homeleaf !== 1 || !Array.isArray(b.pages) || !isObj(b.bodies) || !b.pages.some((p: any) => p?.id === b.root) || b.pages.length > (whole ? 50_000 : 5000)) throw new Error('That file is not a Pagebind template.')
  const keep = (o: any, ok: (v: any) => boolean) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]: any) => /^\w{1,40}$/.test(k) && isObj(v) && v.id === k && typeof v.name === 'string' && ok(v)))
  const pages = b.pages.filter((p: any) => typeof p?.id === 'string' && KINDS.includes(p.kind)).map((p: any) => {
    const o: any = { id: p.id, kind: p.kind, title: String(p.title ?? '').slice(0, 500), icon: cleanIcon(p.icon), cover: String(p.cover ?? ''), parent: typeof p.parent === 'string' ? p.parent : null, order: Number(p.order) || 0, props: isObj(p.props) ? p.props : {} }
    if (typeof p.sub === 'string') o.sub = p.sub; if (typeof p.about === 'string' && p.about) o.about = p.about.slice(0, 2000); if (typeof p.coverY === 'number') o.coverY = p.coverY
    if (whole) for (const f of PAST) if (p[f] !== undefined) o[f] = p[f]
    if (p.wide === true) o.wide = true; if (p.small === true) o.small = true; if (p.font === 'serif' || p.font === 'mono') o.font = p.font
    if (isObj(p.credit) && /^https:\/\/unsplash\.com\//.test(p.credit.url)) o.credit = { name: String(p.credit.name), url: p.credit.url }
    if (isObj(p.views) && Object.keys(p.views).length) { o.schema = keep(p.schema, v => PROPS.includes(v.type) && (!v.options || Array.isArray(v.options))); o.views = keep(p.views, v => VIEWS.includes(v.type)); if (Array.isArray(p.autos)) o.autos = p.autos.filter((a: any) => isObj(a) && Array.isArray(a.actions)); if (isObj(p.sprint)) o.sprint = p.sprint; if (typeof p.start === 'string') o.start = p.start; if (isObj(p.cal) && typeof p.cal.prop === 'string') o.cal = { prop: p.cal.prop, color: String(p.cal.color).slice(0, 10) } }
    return o
  })
  return { ...b, pages, name: String(b.name ?? ''), files: isObj(b.files) ? b.files : undefined }
}

/** Put a bundle into a space with fresh ids. Links between its own pages follow along. */
export async function unpack(space: Space, raw: unknown, to: { parent: string | null; kind?: Page['kind']; title?: string; /** From this person's own space, so all of it can be believed. */ whole?: boolean }) {
  if (space.readOnly) throw new Error('You can only view this space.')
  const b = clean(raw, to.whole), ids = new Map(b.pages.map(p => [p.id!, newId()])), files = new Map<string, string>()
  for (const [ref, f] of Object.entries(b.files ?? {})) files.set(ref, await (space.guest ? holdFile : addFile)(space.id, new File([bytes(f.data)], String(f.name), { type: String(f.type) })))
  const swap = (v: any): any => typeof v === 'string' ? ids.get(v) ?? files.get(v) ?? v : Array.isArray(v) ? v.map(swap) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v
  const docs = b.pages.filter(p => typeof b.bodies[p.id!] === 'string').map(p => { const d = new Y.Doc(); try { Y.applyUpdate(d, bytes(b.bodies[p.id!])) } catch { throw new Error('That template is damaged.') } d.destroy(); return p.id! })
  space.quiet++
  try {
    space.edit(() => { for (const p of b.pages) { const top = p.id === b.root, { id, ...rest } = swap({ ...p, title: '' }) as any
      space.add({ ...rest, title: p.title, ...(top && { parent: to.parent, order: undefined, sub: undefined, ...(to.kind && { kind: to.kind }), ...(to.title !== undefined && { title: to.title }) }), ...(p.kind === 'synced' && !top && { parent: null }) }, id) } })
  } finally { space.quiet-- }
  for (const old of docs) {
    const o = space.openPage(ids.get(old)!); await o.ready
    Y.applyUpdate(o.doc, bytes(b.bodies[old]), 'copy') // on its own: changes made in the same step would count as someone else's, and give the document a new identity
    o.doc.transact(() => { elements(o.doc.getXmlFragment('body'), e => { for (const a of ['page', 'url', 'actions']) { const v = e.getAttribute(a); if (typeof v !== 'string') continue; const n = a === 'actions' ? remap(v, swap) : swap(v); if (n !== v) e.setAttribute(a, n) } }) }, 'copy')
    space.closePage(ids.get(old)!)
  }
  return ids.get(b.root)!
}
/** Puts something into a space that is only in memory, to look at. */
export async function trial(make: (s: Space) => Promise<string> | string) {
  const none = Y.encodeStateAsUpdate(new Y.Doc()), space = new Space('try' + newId(), { data: none, text: async () => none, open: true }); space.quiet++
  const root = await make(space)
  for (const id of Object.keys(space.snap.pages)) { const o = space.openPage(id); await o.ready; const { links } = scan(o.doc.getXmlFragment('body')); if (links.length) space.set(id, { links }); space.closePage(id) }
  space.guest!.open = false; return { space, root }
}
const remap = (v: string, swap: (x: any) => any) => { try { return JSON.stringify(swap(JSON.parse(v))) } catch { return '[]' } }
/** Take a page and all that is inside it to another space. The old one goes to the trash of its space, once the new one is complete. */
export async function moveHouse(from: Space, id: string, to: Space) {
  const p = from.snap.pages[id], b = await bundle(from, id, true, '', true), n = await unpack(to, b, { parent: null, whole: true, ...(p.kind === 'row' && { kind: 'page' as const }) })
  if (Object.values(to.snap.pages).filter(x => to.under(x.id, n)).length < b.pages.filter(x => x.kind !== 'synced').length) { to.trash(n); throw new Error('Not everything arrived, so the page stayed where it was.') }
  from.trash(id); return n
}
export const duplicate = async (space: Space, id: string, to: Parameters<typeof unpack>[2]) => unpack(space, await bundle(space, id, false), to)
/** A template remembers whether it was a page or a database by whether it has views. */
export const kindFor = (p: Page): Page['kind'] => Object.keys(p.views).length ? 'db' : 'page'
