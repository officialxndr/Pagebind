// The window where a date is set: a field to type in, a month to pick from, and what else a date can have.
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { intoWeek } from './config'
import type { Prop } from './space'
import { addDays, DATES, dayOf, endOf, iso, numeric, onDay, orderOf, readWhen, showDate, spanOf, startOf } from './values'
import { REMIND } from './inbox'
import { TextField, toast } from './ui'

/** The first day a month's six weeks show. */
const opens = (month: string) => { const first = month.slice(0, 8) + '01'; return addDays(first, -intoWeek(new Date(first + 'T12:00'))) }
const nextMonth = (day: string, n: number) => { const d = new Date(dayOf(day).slice(0, 8) + '01T12:00'), on = Number(day.slice(8, 10)); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(on, last)); return iso(d) }
/** An hour later, as long as that is the same day. */
const later = (t: string) => { const h = Number(t.slice(1, 3)); return h > 22 ? 'T23:59' : `T${String(h + 1).padStart(2, '0')}${t.slice(3)}` }
/** Which reminders make sense for a date. One already chosen stays in the list. */
export const reminders = (timed: boolean, now?: string) => Object.entries(REMIND).filter(([k]) => timed || k === now || !['at', 'quarter', 'hour'].includes(k))
export const Toggle = ({ name, on, set }: { name: string; on: boolean; set: (on: boolean) => void }) => <label className="item">{name}<input type="checkbox" role="switch" className="toggle end" checked={on} onChange={e => set(e.target.checked)} /></label>

export function DatePick({ prop, v, set, put, close }: { prop: Prop; v?: string; set: (v: string | undefined) => void; /** Changes the property itself. */ put: (p: Partial<Prop>) => void; close: () => void }) {
  const a = v ? startOf(v) : '', b = v?.includes('/') ? endOf(v) : '', today = iso(), order = orderOf(prop.format)
  const [wantEnd, setEnd] = useState(!!prop.range), [wantTime, setTime] = useState(!!prop.time), [side, setSide] = useState<'a' | 'b'>('a'), [month, setMonth] = useState(dayOf(a || today)), [on, setOn] = useState(dayOf(a || today)), [part, setPart] = useState<'' | 'format' | 'remind'>('')
  const ranged = wantEnd || !!b, timed = v ? v.includes('T') : wantTime, box = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null), move = useRef(false), good = useRef(true)
  const look = (day: string) => { setMonth(dayOf(day)); setOn(dayOf(day)) }
  // The date is ready to be typed over. On a phone that would bring up the keyboard, so there the day is chosen first.
  useEffect(() => { if (part) return; if (matchMedia('(pointer:coarse)').matches) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }); else { const i = box.current?.querySelector('input'); i?.focus({ preventScroll: true }); requestAnimationFrame(() => { if (document.activeElement === i) i?.select() }) } }, [part])
  useEffect(() => { if (move.current) { move.current = false; grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true }) } }, [on])
  const early = () => { good.current = false; toast('The end is before the start, so it was not saved.') }
  const endAt = (day: string, t = b ? b.slice(10) : timed && a[10] === 'T' ? day === dayOf(a) ? later(a.slice(10)) : a.slice(10) : '') => day + t
  /** A new start. The end stays, unless that would put it first: then it moves along. */
  const start = (x: string) => { if (!b) return set(x); const kept = spanOf(x, b); set(kept.includes('/') ? kept : dayOf(x) === dayOf(b) ? x : onDay(dayOf(x), v).replace(/^[^/]*/, x)) }
  const pick = (d: string) => {
    look(d)
    if (!a) { set(d + (timed ? 'T09:00' : '')); if (ranged) setSide('b'); return }
    if (!ranged || side === 'a') { start(d + a.slice(10)); if (ranged) setSide('b'); return }
    if (d < dayOf(a)) { set(spanOf(d + a.slice(10), b || a)); return } // picked backwards: the first day becomes the end
    set(spanOf(a, endAt(d))); setSide('a')
  }
  const typed = (which: 'a' | 'b', t: string) => {
    good.current = true
    if (!t.trim()) return which === 'b' ? set(a || undefined) : set(undefined)
    const x = readWhen(t, new Date(), order); if (!x) { good.current = false; return toast(`“${t}” is not a date, so it was not saved.`) }
    look(startOf(x)); if (x.includes('/')) return set(x)
    if (which === 'a' || !a) return start(x[10] === 'T' ? x : x + (a ? a.slice(10) : timed ? 'T09:00' : ''))
    const to = x[10] === 'T' ? x : endAt(x), span = spanOf(a, to); if (!span.includes('/') && to !== a) return early()
    set(span)
  }
  const clocked = (which: 'a' | 'b', t: string) => {
    good.current = true; const x = t && 'T' + t
    if (which === 'a') return start(dayOf(a) + x)
    const to = dayOf(b || a) + x, span = spanOf(a, to); if (x && !span.includes('/') && to !== a) return early()
    set(span)
  }
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); if (good.current) close() } else if (e.key === 'ArrowDown' && (e.target as HTMLInputElement).type !== 'time') { e.preventDefault(); grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus() } }
  const field = (which: 'a' | 'b', x: string) => { const n = !ranged ? '' : which === 'a' ? 'Start' : 'End', mark = () => { good.current = true; setSide(which) }
    return <div className={'date-field' + (ranged && side === which ? ' on' : '')}><TextField aria-label={n || 'Date'} placeholder={which === 'b' ? 'End date' : 'Type a date'} value={x && numeric(x, order)} autoComplete="off" onSave={t => typed(which, t)} onFocus={mark} onKeyDown={enter} />
      {timed && a && <TextField type="time" aria-label={n ? n + ' time' : 'Time'} value={x.slice(11)} onSave={t => clocked(which, t)} onFocus={mark} onKeyDown={enter} />}</div> }
  const keys = (e: React.KeyboardEvent) => { const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], m = { PageUp: -1, PageDown: 1 }[e.key]; if (!n && !m || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); move.current = true; look(n ? addDays(on, n) : nextMonth(on, m!)) }
  const turn = (n: number) => look(nextMonth(month, n))

  if (part) { const format = part === 'format', list = format ? Object.entries(DATES) : [['', 'None'], ...reminders(timed || !!prop.time, prop.remind).map(([k, [n]]) => [k, n])], now = (format ? prop.format : prop.remind) ?? ''
    return <div className="date-pick"><button className="item" onClick={() => setPart('')}><ChevronLeft size={16} />Back</button><h4>{format ? 'Date format' : 'Remind'}</h4>
      {list.map(([k, n]) => <button key={k} className="item" aria-pressed={k === now} onClick={() => { put(format ? { format: k || undefined } : { remind: k || undefined }); setPart('') }}>{n}{format && <span className="end muted">{showDate(dayOf(a || today), k)}</span>}</button>)}
      <p className="muted pad">This is for every date in “{prop.name}”.</p></div> }
  const from = opens(month), days = Array.from({ length: 42 }, (_, i) => addDays(from, i)), at = new Date(month + 'T12:00'), A = dayOf(a), B = dayOf(b || a)
  return <div className="date-pick"><div ref={box} className={'date-fields' + (timed ? ' timed' : '')}>{field('a', a)}{ranged && field('b', b)}</div>
    <div className="date-head"><b aria-live="polite">{at.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</b><button className="date-today" onClick={() => pick(today)}>Today</button><button className="ghost-btn" aria-label="Previous month" onClick={() => turn(-1)}><ChevronLeft size={18} /></button><button className="ghost-btn" aria-label="Next month" onClick={() => turn(1)}><ChevronRight size={18} /></button></div>
    <div className="date-grid" ref={grid} role="group" aria-label="Days" onKeyDown={keys}>{days.slice(0, 7).map(d => <span key={d} aria-hidden="true">{new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}</span>)}
      {days.map(d => <button key={d} data-date={d} tabIndex={d === on ? 0 : -1} aria-pressed={d === A || d === B} aria-current={d === today ? 'date' : undefined} aria-label={new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} className={[d.slice(0, 7) !== month.slice(0, 7) && 'other', A && B > A && d >= A && d <= B && 'in', d === A && 'from', d === B && 'to'].filter(Boolean).join(' ')} onClick={() => pick(d)}><i>{Number(d.slice(8))}</i></button>)}</div>
    <div className="sep" />
    <Toggle name="End date" on={ranged} set={x => { setEnd(x); setSide(x && a ? 'b' : 'a'); if (!x && b) set(a) }} />
    <button className="item" onClick={() => setPart('format')}>Date format<span className="end muted">{DATES[prop.format ?? ''] ?? DATES['']}</span><ChevronRight size={15} /></button>
    <Toggle name="Include time" on={timed} set={x => { setTime(x); if (!a) return; if (!x) return set(spanOf(dayOf(a), dayOf(b))); const s = dayOf(a) + 'T09:00'; set(b ? spanOf(s, dayOf(b) + 'T10:00') : s) }} />
    <button className="item" onClick={() => setPart('remind')}>Remind<span className="end muted clip">{prop.remind ? REMIND[prop.remind]?.[0] ?? 'None' : 'None'}</span><ChevronRight size={15} /></button>
    <div className="sep" /><button className="item" disabled={!v} onClick={() => { set(undefined); close() }}>Clear</button></div>
}
