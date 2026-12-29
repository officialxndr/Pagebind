// Taking pages and items elsewhere, and a look at a page before going there.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { FolderTree, House } from 'lucide-react'
import { config, prefs } from './config'
import { inTrash, open, spaces, useSnap, type Option, type Page, type Space } from './space'
import { pageState } from './local'
import { COMPUTED, newOption, propsOf, showTime, valueOf } from './values'
import { CoverOf } from './covers'
import { moveHouse } from './templates'
import { Dialog, go, Icon, ownLink, titleOf, toast } from './ui'

/** An item that goes to another database keeps every value that has a property of the same name and kind there. */
function carried(space: Space, r: Page, to: Page): [string, any][] {
  const s = space.snap, from = s.pages[r.parent ?? '']; if (from?.kind !== 'db') return []
  return propsOf(from).flatMap((p): [string, any][] => {
    const v = valueOf(s, r, p), t = Object.values((space.pages.get(to.id)?.get('schema') as { toJSON: () => Page['schema'] } | undefined)?.toJSON() ?? {}).find(x => !x.reverse && x.name.trim().toLowerCase() === p.name.trim().toLowerCase() && !COMPUTED.includes(x.type)); if (!t || v === undefined || COMPUTED.includes(p.type)) return []
    const picks = (x: string) => ['select', 'status', 'multi'].includes(x)
    if (picks(p.type) && picks(t.type)) {
      const all = [...(t.options ?? [])], ids = [v].flat().flatMap((id: string) => { const o = p.options?.find(o => o.id === id); if (!o) return []; let hit: Option | undefined = all.find(x => x.name.toLowerCase() === o.name.toLowerCase()); if (!hit) all.push(hit = { ...newOption(o.name, all.length), color: o.color, ...(t.type === 'status' && { group: o.group ?? 'doing' }) }); return [hit.id] })
      if (all.length !== (t.options?.length ?? 0)) space.setSchema(to.id, { ...t, options: all }); return ids.length ? [[t.id, t.type === 'multi' ? ids : ids[0]]] : []
    }
    return p.type === t.type && (p.type !== 'relation' || p.to === t.to) ? [[t.id, v]] : []
  })
}
/** Put pages or items inside another page, in a database, or at the top. */
export function moveTo(space: Space, ids: string[], to: string | null) {
  const s = space.snap, target = to ? s.pages[to] : undefined, was = ids.map(i => s.pages[i]).filter(p => p && !(to && space.under(to, p.id)) && p.parent !== to); if (!was.length) return
  const added: [string, string][] = [], last = Math.max(0, ...Object.values(s.pages).filter(p => p.parent === to).map(p => p.order)); space.quiet++
  space.edit(() => was.forEach((p, i) => {
    const kind = p.kind === 'db' ? 'db' : target?.kind === 'db' ? 'row' : 'page', values = kind === 'row' && target ? carried(space, p, target) : []
    space.set(p.id, { parent: to, kind, order: last + i + 1, sub: undefined }); for (const [k, v] of values) { space.setProp(p.id, k, v); added.push([p.id, k]) }
  })); space.quiet--; void space.rehome(was.map(p => p.id), was.map(p => p.parent), to)
  toast(`${was.length > 1 ? `${was.length} items` : `“${titleOf(was[0])}”`} moved to ${target ? titleOf(target) : 'the top of your pages'}.`, { label: 'Undo', run: () => space.edit(() => { for (const [id, k] of added) space.setProp(id, k, undefined); for (const p of was) space.set(p.id, { parent: p.parent, kind: p.kind, order: p.order, sub: p.sub }); for (const p of was) void space.rehome([p.id], [to], p.parent) }) }, ...(target ? [{ label: 'Open', run: () => go(space.id, target.id) }] : []))
}

let job: { space: Space; ids: string[] } | null = null; const subs = new Set<() => void>(), ask = (j: typeof job) => { job = j; subs.forEach(f => f()) }
export const askWhere = (space: Space, ids: string[]) => ask({ space, ids })
export function MoveDialog() {
  const j = useSyncExternalStore(f => (subs.add(f), () => void subs.delete(f)), () => job); return j && <Where key={j.ids.join()} {...j} />
}
async function toSpace(space: Space, ids: string[], id: string) {
  const name = spaces.get(id)?.snap.name ?? 'the other space', l = ids.filter(i => space.snap.pages[i]), what = l.length > 1 ? `${l.length} pages` : `“${titleOf(space.snap.pages[l[0]])}”`; toast(`Moving ${what}…`)
  try {
    const to = await open(id); await to.loaded; const made: string[] = [], gone: string[] = []; for (const i of l) { made.push(await moveHouse(space, i, to)); gone.push(i) }
    if (gone.includes(location.hash.split('/')[2])) go(id, made[gone.indexOf(location.hash.split('/')[2])])
    toast(`${what} moved to ${name}. Links to ${l.length > 1 ? 'them' : 'it'} from this space no longer work.`, { label: 'Undo', run: () => { gone.forEach(i => space.restore(i)); made.forEach(i => to.trash(i)); go(space.id, gone[0]) } }, ...(location.hash.includes(made[0]) ? [] : [{ label: 'Open', run: () => go(id, made[0]) }]))
  } catch (e: any) { toast(e.message) }
}
function Where({ space, ids }: { space: Space; ids: string[] }) {
  const s = useSnap(space), [q, setQ] = useState(''), [i, setI] = useState(0), find = q.trim().toLowerCase(), here = ids.map(x => s.pages[x]?.parent ?? null), row = s.pages[ids[0]]?.kind === 'row'
  const path = (p: Page) => { const l: string[] = []; for (let x = p.parent; x && s.pages[x] && l.length < 6; x = s.pages[x].parent) l.unshift(titleOf(s.pages[x])); return l.join(' / ') }
  const list = useMemo(() => Object.values(s.pages).filter(p => ['page', 'db', 'row'].includes(p.kind) && !p.locked && !inTrash(s, p.id) && !(here.length === 1 && here[0] === p.id) && !ids.some(x => space.under(p.id, x)) && titleOf(p).toLowerCase().includes(find) && (find || p.kind !== 'row')).sort((a, b) => (row ? +(b.kind === 'db') - +(a.kind === 'db') : 0) || +!titleOf(a).toLowerCase().startsWith(find) - +!titleOf(b).toLowerCase().startsWith(find) || b.updated - a.updated).slice(0, 40), [s, find])
  const others = row ? [] : config.spaces.filter(x => x.id !== space.id && x.role !== 'viewer' && spaces.get(x.id)?.snap.ready && spaces.get(x.id)!.snap.name.toLowerCase().includes(find))
  const top = !find && here.some(h => h !== null), all: (Page | null)[] = [...(top ? [null] : []), ...list], run = (p: Page | null) => { ask(null); moveTo(space, ids, p?.id ?? null) }, at = Math.min(i, all.length - 1)
  return <Dialog className="finder" label="Move to" onClose={() => ask(null)}><input autoFocus aria-label="Where to move it" placeholder={ids.length > 1 ? `Move ${ids.length} items to` : `Move “${titleOf(s.pages[ids[0]])}” to`} value={q} onChange={e => { setQ(e.target.value); setI(0) }} onKeyDown={e => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); setI((at + d + all.length) % (all.length || 1)) } if (e.key === 'Enter' && all.length) { e.preventDefault(); run(all[at]) } }} />
    <div className="hits">{all.map((p, n) => <button key={p?.id ?? 'top'} className={n === at ? 'on' : ''} ref={el => { if (n === at) el?.scrollIntoView({ block: 'nearest' }) }} onPointerMove={() => n !== at && setI(n)} onClick={() => run(p)}>{p ? <Icon page={p} /> : <FolderTree size={18} />}<span><b>{p ? titleOf(p) : 'The top of your pages'}</b>{p && path(p) && <small>{path(p)}</small>}</span>{p?.kind === 'db' && <small className="end">Database</small>}</button>)}{!!others.length && <><h4>To another space</h4>{others.map(x => <button key={x.id} onClick={() => { ask(null); void toSpace(space, ids, x.id) }}><House size={18} /><span><b>{spaces.get(x.id)!.snap.name}</b><small>Everyone in that space will be able to see it</small></span></button>)}</>}{!all.length && !others.length && <p className="muted pad">No page matches.</p>}</div></Dialog>
}

/** Rest the pointer on a link to a page to see what it is. */
export function PagePeek({ space }: { space: Space }) {
  const [at, setAt] = useState<{ id: string; box: DOMRect } | null>(null), p = at && space.snap.pages[at.id]
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined, on: Element | null = null; const off = () => { clearTimeout(t); on = null; setAt(null) }
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons || prefs().peeks === false) return; const el = (e.target as Element).closest?.('[data-page-link],.bn-editor a[href*="#/"]') ?? null; if (el === on) return
      off(); if (!el) return; const link = el.getAttribute('data-page-link') ?? ownLink((el as HTMLAnchorElement).href ?? '')?.page; if (!link) return
      on = el; t = setTimeout(() => el.isConnected && setAt({ id: link, box: el.getBoundingClientRect() }), 450)
    }
    addEventListener('pointerover', over); for (const k of ['pointerdown', 'keydown', 'wheel', 'hashchange']) addEventListener(k, off, true)
    return () => { clearTimeout(t); removeEventListener('pointerover', over); for (const k of ['pointerdown', 'keydown', 'wheel', 'hashchange']) removeEventListener(k, off, true) }
  }, [space])
  if (!at || !p || inTrash(space.snap, p.id)) return null
  const up = at.box.bottom + 250 > innerHeight && at.box.top > 260, text = p.kind === 'db' ? p.about : pageState.get(p.id)?.text?.trim(), rows = p.kind === 'db' ? Object.values(space.snap.pages).filter(r => r.parent === p.id && r.kind === 'row' && !r.trashed).length : 0
  return <div className="page-peek" role="tooltip" style={{ left: Math.max(8, Math.min(at.box.left, innerWidth - 316)), ...(up ? { bottom: innerHeight - at.box.top + 6 } : { top: at.box.bottom + 6 }) }}>{p.cover && <div className="thumb"><CoverOf value={p.cover} small /></div>}<b><Icon page={p} size={17} />{titleOf(p)}</b>{text && <p>{text.slice(0, 260)}</p>}<small>{p.kind === 'db' ? `${rows} ${rows === 1 ? 'item' : 'items'}. ` : ''}Changed {showTime(p.updated)}</small></div>
}
