// Where a day starts: the pages this person was at last, and what waits for them.
import { useMemo, useState } from 'react'
import { CalendarDays, Check, Cog, FileText, Plus, Search } from 'lucide-react'
import { config, useConfig } from './config'
import { inTrash, useSnap, type Page, type Prop, type Space } from './space'
import { addDays, dayOf, endOf, isDay, isDone, iso, propsOf, showDate, startOf, statusProp } from './values'
import { CoverOf } from './covers'
import { openRow, Icon, titleOf, toast } from './ui'

/** Pages opened on this device, the last one first. */
const KEY = 'homeleaf-seen', seen = (space: string): [string, number][] => { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '{}')[space]; return Array.isArray(l) ? l : [] } catch { return [] } }
export function visited(space: string, page: string) {
  try { const all = JSON.parse(localStorage.getItem(KEY) ?? '{}'); all[space] = [[page, Date.now()], ...seen(space).filter(([p]) => p !== page)].slice(0, 24); localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* no room: only not remembered */ }
}
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000), f = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' }); return m < 1 ? 'Just now' : m < 60 ? f.format(-m, 'minute') : m < 60 * 24 ? f.format(-Math.round(m / 60), 'hour') : f.format(-Math.round(m / 1440), 'day') }

interface Item { row: Page; db: Page; day: string; end: string; /** Can be ticked off. */ todo: boolean }
/** Things given to this person or made by them that are not done, and anything of theirs with a date in the coming week. */
export function waiting(space: Space, now = iso()): Record<'late' | 'today' | 'soon' | 'open', Item[]> {
  const s = space.snap, me = config.me?.id, out: ReturnType<typeof waiting> = { late: [], today: [], soon: [], open: [] }, dbs = new Map<string, { db: Page; who: Prop[]; date?: Prop; status?: Prop } | null>()
  const of = (id: string) => { let d = dbs.get(id); if (d === undefined) { const db = s.pages[id], l = db && !inTrash(s, id) ? propsOf(db) : []; dbs.set(id, d = l.length ? { db, who: l.filter(p => p.type === 'person'), date: l.find(p => p.type === 'date' && /due|deadline|when|date|start/i.test(p.name)) ?? l.find(p => p.type === 'date'), status: statusProp(db) } : null) } return d }
  for (const row of Object.values(s.pages)) {
    if (row.kind !== 'row' || row.trashed) continue
    const d = of(row.parent ?? ''); if (!d) continue
    const mine = d.who.some(p => row.props[p.id] === me); if (!mine && (d.who.some(p => row.props[p.id]) || row.by && row.by !== me && s.people[row.by])) continue
    const v = d.date && row.props[d.date.id], day = isDay(v) ? dayOf(startOf(v)) : '', end = isDay(v) ? dayOf(endOf(v)) : '', todo = !!d.status; if (todo && isDone(d.db, row)) continue
    const it = { row, db: d.db, day: isDay(v) ? v : '', end, todo }
    if (!day) { if (mine && todo) out.open.push(it) } else if (end < now) { if (todo && (mine || end >= addDays(now, -60))) out.late.push(it) } else if (day <= now) out.today.push(it); else if (day <= addDays(now, 7)) out.soon.push(it)
  }
  for (const l of Object.values(out)) l.sort((a, b) => a.day.localeCompare(b.day) || a.row.order - b.row.order)
  return out
}
/** Tick something off, whatever its database uses for that. */
export function finish(space: Space, { row, db }: Pick<Item, 'row' | 'db'>) {
  const p = statusProp(db); if (!p) return; const was = row.props[p.id], done = p.type === 'checkbox' ? true : (p.options?.find(o => o.group === 'done') ?? p.options?.find(o => /^(done|complete|completed|finished|closed)$/i.test(o.name)) ?? p.options?.at(-1))?.id
  space.setProp(row.id, p.id, done); toast(`“${titleOf(row)}” is done.`, { label: 'Undo', run: () => space.setProp(row.id, p.id, was) })
}

const FEW = 6
function Part({ space, name, list, late }: { space: Space; name: string; list: Item[]; late?: boolean }) {
  const [all, setAll] = useState(false); if (!list.length) return null
  return <section><h3 className={late ? 'late' : undefined}>{name}<span className="muted">{list.length}</span></h3>{list.slice(0, all ? undefined : FEW).map(it => <div key={it.row.id} className="due">
    {it.todo && !space.readOnly ? <button className="tick" aria-label={`Mark ${titleOf(it.row)} as done`} title="Mark as done" onClick={() => finish(space, it)}><Check size={13} strokeWidth={3} /></button> : <CalendarDays size={18} />}
    <button className="due-name" onClick={() => openRow(space.id, it.row.id)}><b><Icon page={it.row} size={16} />{titleOf(it.row)}</b><small><Icon page={it.db} size={13} />{titleOf(it.db)}</small></button>{it.day && <time className={late ? 'late' : 'muted'}>{showDate(it.day)}</time>}</div>)}
    {list.length > FEW && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${list.length - FEW} more`}</button>}</section>
}
export function Home({ space, find, make, today, settings }: { space: Space; find: () => void; make: () => void; today: () => void; settings: () => void }) {
  const snap = useSnap(space), c = useConfig(), h = new Date().getHours(), w = useMemo(() => waiting(space), [snap, c.me]), n = w.late.length + w.today.length + w.soon.length + w.open.length
  const last = useMemo(() => seen(space.id), [space, snap]).filter(([p]) => snap.pages[p] && !snap.pages[p].draft && !inTrash(snap, p)), known = new Set(last.map(([p]) => p))
  const recent = [...last, ...Object.values(snap.pages).filter(p => ['page', 'db'].includes(p.kind) && !known.has(p.id) && !inTrash(snap, p.id)).sort((a, b) => b.updated - a.updated).map(p => [p.id, p.updated] as [string, number])].slice(0, 8)
  return <div className="home"><button className="home-set phone-only ghost-btn" aria-label="Settings" onClick={settings}><Cog size={21} /></button><h1>{h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}{c.me?.name ? `, ${c.me.name.split(' ')[0]}` : ''}</h1><p className="muted">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
    <div className="row-btns"><button className="btn plain" onClick={find}><Search size={16} />Search</button>{!space.readOnly && <><button className="btn plain" onClick={make}><Plus size={16} />New page</button><button className="btn plain" onClick={today}><CalendarDays size={16} />Today’s journal</button></>}</div>
    {!!recent.length && <><h2>Pick up where you left off</h2><div className="recent">{recent.map(([id, at]) => { const p = snap.pages[id]; return <a key={id} href={`#/${space.id}/${id}`} draggable={false}><span className="recent-top">{p.cover ? <CoverOf value={p.cover} small /> : null}</span><span className="recent-icon"><Icon page={p} size={26} /></span><b>{titleOf(p)}</b><small>{ago(at)}</small></a> })}</div></>}
    <h2>What is waiting</h2>{n ? <div className="waiting"><Part space={space} name="Late" list={w.late} late /><Part space={space} name="Today" list={w.today} /><Part space={space} name="Next 7 days" list={w.soon} /><Part space={space} name="No date yet" list={w.open} /></div>
      : <div className="nothing"><FileText size={20} /><p>Nothing is waiting for you. Items from your databases show up here when they are given to you or have a date in the coming week.</p></div>}
    {n > 0 && <p className="muted small">Your own items and those given to you, from every database in this space.</p>}</div>
}
