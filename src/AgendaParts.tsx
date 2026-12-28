// Pieces of the calendar: what an event shows, the card it opens, a small month, a plain list of days, and items still without a date.
import { useEffect, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useSnap, type Page, type Prop, type Space } from './space'
import { config, intoWeek, setConfig, type CalLook } from './config'
import { addDays, clock, dayOf, isDay, isDone, iso, propsOf, showDate, statusProp, valueOf } from './values'
import { Cell, Show } from './cells'
import { Toggle } from './dates'
import { finish } from './Home'
import type { Linked, Outside } from './linked'
import { CalendarDetails } from './ViewSettings'
import { Icon, Menu, openRow, startDrag, TextField, titleOf, trashPage } from './ui'

/** Anything on the calendar. The end is the first moment after it. */
export interface Ev { key: string; title: string; start: string; end: string; whole: boolean; color: string; done?: boolean; row?: Page; db?: Page; /** Where that database is. It need not be the open space. */ space?: Space; /** The chosen properties that say something. */ bits?: Prop[]; out?: Outside; cal?: Linked; /** Its length is a guess: only a start was given. */ short?: boolean; can: boolean }
export interface Source { db: Page; space: Space }
export interface Given { days: string[]; /** Days in a week: five without weekends. */ cols: number; hour: number; all: Ev[]; today: string; open: (e: Ev, box: DOMRect) => void; menu: (e: React.MouseEvent, x: Ev) => void; move: (e: Ev, start: string, end: string, whole?: boolean, short?: boolean) => void; /** Dropped on a day, or on its hours. */ drop: (e: Ev, from: string, el: HTMLElement, y: number) => void; fresh: (start: string, end: string, box: DOMRect) => void; can: boolean; toDay: (d: string) => void }
export const minute = (v: string) => Number(v.slice(11, 13)) * 60 + Number(v.slice(14, 16)), time = (v: string) => clock(new Date(v))
export const lastDay = (e: Ev) => e.whole ? addDays(e.end, -1) : minute(e.end) === 0 && dayOf(e.end) > dayOf(e.start) ? addDays(e.end, -1) : dayOf(e.end)
export const monday = (d: string) => addDays(d, -intoWeek(new Date(d + 'T12:00')))

const says = (space: Space, row: Page, p: Prop) => { const v = valueOf(space.snap, row, p); return v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && !v.length) }
/** The properties chosen for the events of a database, without the empty ones. */
export const bitsOf = (space: Space, db: Page, row: Page) => db.cal?.show?.length ? propsOf(db).filter(p => db.cal!.show!.includes(p.id) && p.id !== db.cal!.prop && p.type !== 'button' && says(space, row, p)) : []
/** Types that mean little without their name beside them. */
const BARE = ['number', 'date', 'formula', 'rollup', 'created', 'edited']
export const Bits = ({ e, lines }: { e: Ev; /** Never cut off half a line. */ lines?: number }) => !e.bits?.length ? null : <span className="ev-bits" style={lines ? { maxHeight: lines * 20 - 2 } : undefined}>{e.bits.map(p => <span key={p.id} className="bit" title={p.name}>{BARE.includes(p.type) && <i>{p.name}</i>}<Show space={e.space!} prop={p} row={e.row!} /></span>)}</span>

/** Lights up the day under something being dragged, and the time where it is dropped on hours. */
export const hover = (el: HTMLElement | null, y: number, _x = 0, done = false) => {
  const a = document.querySelector('.agenda'); a?.classList.toggle('moving', !done); a?.querySelectorAll('.over').forEach(o => o.classList.remove('over'))
  if (el?.dataset.drop === 'agenda') { el.classList.add('over'); el.style.setProperty('--y', String(quarter(y) / 1440)) }
}
export const quarter = (y: number) => Math.max(0, Math.min(1425, Math.round(y * 96) * 15))

// ---------------------------------------------------------------- the card of an item
export function ItemCard({ space, id, color, close }: { space: Space; id: string; color: string; close: () => void }) {
  const s = useSnap(space), row = s.pages[id], db = s.pages[row?.parent ?? ''], [all, setAll] = useState(false), [first] = useState(() => new Set(db ? propsOf(db).filter(p => says(space, row, p)).map(p => p.id) : []))
  const gone = !row || !!row.trashed || !db; useEffect(() => { if (gone) close() }, [gone]); if (gone) return null
  const l = propsOf(db).filter(p => p.type !== 'button' && p.id !== db.cal?.prop), some = l.filter(p => first.has(p.id) || db.cal?.show?.includes(p.id) || says(space, row, p)), date = db.schema[db.cal?.prop ?? ''], can = !space.readOnly
  return <div className="ev ev-card"><div className="card-acts"><span className="who muted"><i className={`dot h-${color}`} /><span className="clip">{titleOf(db)}</span></span><button className="btn plain" onClick={() => { close(); openRow(space.id, id, { open: 'centre' }) }}>Open</button>{can && <><Menu className="ghost-btn" width={260} title="Choose what events show" label={<SlidersHorizontal size={16} />}>{() => <CalendarDetails space={space} db={db} />}</Menu><button className="ghost-btn" aria-label="Move to trash" title="Move to trash" onClick={() => { close(); trashPage(space, id) }}><Trash2 size={16} /></button></>}</div>
    <div className="card-name"><Icon page={row} size={19} /><TextField className="ev-name" aria-label="Title" placeholder="Untitled" disabled={!can} value={row.title} onSave={t => space.set(id, { title: t.trim() })} /></div>
    <div className="ev-rows">{[...(date ? [date] : []), ...(all ? l : some)].map(p => <div key={p.id}><span className="clip muted" title={p.name}>{p.name}</span><Cell space={space} db={db.id} row={row} prop={p} /></div>)}</div>
    {some.length < l.length && <button className="item muted" onClick={() => setAll(!all)}><ChevronRight size={15} className={all ? 'down' : ''} />{all ? 'Hide empty properties' : `${l.length - some.length} empty ${l.length - some.length === 1 ? 'property' : 'properties'}`}</button>}
    {can && statusProp(db) && !isDone(db, row) && <button className="item" onClick={() => { close(); finish(space, { row, db }) }}><Check size={16} />Mark as done</button>}</div>
}

// ---------------------------------------------------------------- beside the calendar
export function Mini({ day, days, busy, go }: { day: string; days: string[]; /** Days with something on them. */ busy: Set<string>; go: (d: string) => void }) {
  const [m, setM] = useState(day), today = iso(), from = monday(m.slice(0, 8) + '01'), l = Array.from({ length: 42 }, (_, i) => addDays(from, i)), turn = (n: number) => setM(iso(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1, 12))); useEffect(() => setM(day), [day])
  return <div className="mini"><div className="date-head"><b>{new Date(m + 'T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button className="ghost-btn" aria-label="Previous month" onClick={() => turn(-1)}><ChevronLeft size={16} /></button><button className="ghost-btn" aria-label="Next month" onClick={() => turn(1)}><ChevronRight size={16} /></button></div>
    <div className="date-grid">{l.slice(0, 7).map(d => <span key={d} aria-hidden="true">{new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>)}{l.map(d => <button key={d} data-mini={d} aria-current={d === today ? 'date' : undefined} aria-label={`Go to ${showDate(d)}${busy.has(d) ? ', has events' : ''}`} className={[d.slice(0, 7) !== m.slice(0, 7) && 'other', days.length < 10 && days.includes(d) && 'in', d === today && 'to', busy.has(d) && 'busy'].filter(Boolean).join(' ')} onClick={() => go(d)}><i>{Number(d.slice(8))}</i></button>)}</div></div>
}
const FEW = 6
/** Items of the shown databases that have no date yet. They can be dragged on to a day. */
export function Undated({ list, open, place }: { list: Source[]; open: (row: Page, from: Source, box: DOMRect) => void; place: (row: Page, from: Source, el: HTMLElement, y: number) => void }) {
  const [all, setAll] = useState(false), shut = !!config.calLook?.shut, by = new Map(list.map(x => [x.db.id, x])), l = [...new Set(list.map(x => x.space))].flatMap(s => Object.values(s.snap.pages).filter(r => { const d = r.kind === 'row' && !r.trashed ? by.get(r.parent ?? '')?.db : undefined; return d && !isDay(r.props[d.cal!.prop]) && !isDone(d, r) }).sort((a, b) => a.order - b.order))
  if (!l.length) return null
  return <section className="undated"><button className="twist-row" aria-expanded={!shut} onClick={() => setLook({ shut: !shut || undefined })}><ChevronRight size={14} /><h4>No date</h4><span className="muted">{l.length}</span></button>
    {!shut && <>{l.slice(0, all ? 200 : FEW).map(r => { const x = by.get(r.parent!)!, { db: d, space } = x; return <button key={r.id} className={`undated-item hue h-${d.cal!.color}`} title={space.readOnly ? titleOf(r) : 'Drag it on to a day'} onClick={e => open(r, x, e.currentTarget.getBoundingClientRect())} onPointerDown={e => !space.readOnly && startDrag(e, hover, (el, y) => { if (el.dataset.drop === 'agenda') place(r, x, el, y) }, titleOf(r))}>{r.icon && <Icon page={r} size={14} />}<span className="clip">{titleOf(r)}</span></button> })}
      {l.length > FEW && <button className="link small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${l.length - FEW} more`}</button>}</>}</section>
}
export const setLook = (p: Partial<CalLook>) => setConfig({ calLook: { ...config.calLook, ...p } })
export const LookMenu = ({ look, many }: { look: CalLook; many: boolean }) => <>{many && <Toggle name="Only this space" on={!!look.one} set={x => setLook({ one: x || undefined })} />}<Toggle name="Details on events" on={look.details !== false} set={x => setLook({ details: x ? undefined : false })} /><Toggle name="Finished items" on={look.done !== false} set={x => setLook({ done: x ? undefined : false })} /><Toggle name="Weekends" on={look.weekends !== false} set={x => setLook({ weekends: x ? undefined : false })} /><Toggle name="Taller hours" on={!!look.tall} set={x => setLook({ tall: x || undefined })} /><p className="muted pad small">These are only for you, on this device. What events show is chosen for each database, under its … at the side.</p></>

// ---------------------------------------------------------------- day after day, as a list
export function DayList(g: Given) {
  const groups = g.days.map(d => ({ d, l: g.all.filter(e => (dayOf(e.start) < g.days[0] ? g.days[0] : dayOf(e.start)) === d) })).filter(x => x.l.length || x.d === g.today)
  return <div className="day-rows">{groups.map(({ d, l }) => { const t = new Date(d + 'T12:00'); return <section key={d} className={d === g.today ? 'today' : ''}><button className="day-name" onClick={() => g.toDay(d)}><b>{t.getDate()}</b><span>{t.toLocaleDateString(undefined, { weekday: 'long' })}<small>{t.toLocaleDateString(undefined, { month: 'long' })}</small></span></button>
    <div>{l.map(e => { const last = lastDay(e); return <button key={e.key} className={`day-row h-${e.color}` + (e.done ? ' done' : '')} onContextMenu={x => g.menu(x, e)} onClick={x => g.open(e, x.currentTarget.getBoundingClientRect())}><span className="day-time">{e.whole ? 'All day' : time(e.start)}{last > d ? <small>until {showDate(last)}</small> : !e.whole && !e.short && <small>to {time(e.end)}</small>}</span><i className="day-bar" /><span className="day-what"><b>{e.row?.icon && <><Icon page={e.row} size={15} /> </>}{e.title}</b><Bits e={e} />{e.out?.place && <small>{e.out.place}</small>}</span><span className="muted clip day-from">{e.db ? titleOf(e.db) : e.cal?.name}</span></button> })}{!l.length && <p className="muted">Nothing today.</p>}</div></section> })}
    {!g.all.length && <p className="muted pad">Nothing else in these four weeks.</p>}</div>
}
