import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { Page } from './space'
import type { VP } from './Database'
import { addDays, dayOf, daysBetween, iso, isDay, isDone, endOf, onDay, showDate, spanOf, startOf } from './values'
import { openRow, titleOf } from './ui'

const W = { day: 38, week: 16, month: 5 }, H = 40
interface Drag { id: string; part: 'move' | 'start' | 'end'; days: number }

export function Timeline({ space, db, view, rows, add, save }: VP) {
  const zoom = view.zoom ?? 'day', w = W[zoom], box = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<Drag | null>(null), a = db.schema[view.date ?? ''], b = db.schema[view.end ?? '']
  const open = (r: Page) => openRow(space.id, r.id, view)
  const span = (r: Page): [string, string] | null => { let s = r.props[a?.id], e = b ? r.props[b.id] : isDay(s) ? endOf(s) : s; s ??= e; e ??= s; if (!isDay(s) || !isDay(e)) return null; s = dayOf(s); e = dayOf(b ? e : endOf(e)); return e < s ? [s, s] : [s, e] }
  const placed = a ? rows.filter(span) : [], today = iso()
  const low = placed.reduce((m, r) => span(r)![0] < m ? span(r)![0] : m, today), high = placed.reduce((m, r) => span(r)![1] > m ? span(r)![1] : m, today)
  // Always a little room on each side, and never an endless chart because of one mistyped year.
  const from = addDays(low < addDays(today, -1500) ? addDays(today, -1500) : low, zoom === 'month' ? -45 : -10), total = Math.min(3500, Math.max(daysBetween(from, high) + (zoom === 'month' ? 120 : 30), Math.ceil(1100 / w))), x = (d: string) => daysBetween(from, d) * w
  useLayoutEffect(() => { const el = box.current; if (el) el.scrollLeft = Math.max(0, x(today) - 160) }, [zoom, !a])
  const off = space.readOnly || !a
  const moved = (r: Page): [string, string] => { const [s, e] = span(r)!; if (drag?.id !== r.id) return [s, e]; const n = drag.days; if (drag.part === 'move') return [addDays(s, n), addDays(e, n)]; if (drag.part === 'start') { const t = addDays(s, n); return [t > e ? e : t, e] } const t = addDays(e, n); return [s, t < s ? s : t] }
  const place = (r: Page, s: string, e: string) => { const was = r.props[a.id]; if (!b) return space.setProp(r.id, a.id, spanOf(s + startOf(was).slice(10), e === s && !was.includes('/') ? undefined : e + endOf(was).slice(10))); space.setProp(r.id, a.id, onDay(s, was)); if (b && (r.props[b.id] || e !== s)) space.setProp(r.id, b.id, onDay(e, r.props[b.id])) }
  const settle = (r: Page, [s, e]: [string, string]) => space.edit(() => {
    place(r, s, e); if (!view.dep || view.push === false) return
    // Anything waiting for this one moves just far enough to start after it ends.
    const ends = new Map([[r.id, e]]), queue = [r.id], seen = new Set<string>()
    while (queue.length) { const id = queue.shift()!; if (seen.has(id)) continue; seen.add(id); for (const n of placed) { if (!n.props[view.dep]?.includes(id) || seen.has(n.id)) continue; const [ns, ne] = span(n)!, need = addDays(ends.get(id)!, 1); const cur = ends.has(n.id) ? addDays(ends.get(n.id)!, -daysBetween(ns, ne)) : ns; if (cur < need) { const end = addDays(need, daysBetween(ns, ne)); place(n, need, end); ends.set(n.id, end); queue.push(n.id) } } }
  })
  const grab = (ev: React.PointerEvent, r: Page, part: Drag['part']) => {
    if (off || ev.button) return; ev.stopPropagation(); const el = ev.currentTarget as HTMLElement, x0 = ev.clientX; let days = 0, on = false; el.setPointerCapture(ev.pointerId)
    const move = (m: PointerEvent) => { if (!on && Math.abs(m.clientX - x0) < 5) return; on = true; days = Math.round((m.clientX - x0) / w); setDrag({ id: r.id, part, days }) }
    const up = (m: PointerEvent) => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); setDrag(null); if (m.type === 'pointerup') { if (!on) open(r); else if (days) { const [s, e] = span(r)!, t = part === 'end' ? s : addDays(s, days), f = part === 'start' ? e : addDays(e, days); settle(r, part === 'start' && t > e ? [e, e] : part === 'end' && f < s ? [s, s] : [t, f]) } } }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  const nudge = (ev: React.KeyboardEvent, r: Page) => { const n = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0; if (ev.key === 'Enter') open(r); if (!n || off) return; ev.preventDefault(); const [s, e] = span(r)!; settle(r, ev.shiftKey ? [s, addDays(e, n) < s ? s : addDays(e, n)] : [addDays(s, n), addDays(e, n)]) }
  useEffect(() => { const el = box.current; if (!el) return; const f = (e: WheelEvent) => { if (e.shiftKey && !e.deltaX) { el.scrollLeft += e.deltaY; e.preventDefault() } }; el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f) }, [!a])
  if (!a) return <p className="muted pad">Choose a Date property for when rows start, under View options.</p>
  const at = new Map(placed.map((r, i) => [r.id, i])), links = view.dep ? placed.flatMap(r => ((r.props[view.dep!] ?? []) as string[]).filter(i => at.has(i)).map(i => [placed[at.get(i)!], r] as const)) : []
  const days = Array.from({ length: total }, (_, i) => addDays(from, i)), months: [string, number][] = []; for (const d of days) { const k = d.slice(0, 7); if (months.at(-1)?.[0] === k) months.at(-1)![1]++; else months.push([k, 1]) }
  const weekend = (d: string) => [0, 6].includes(new Date(d + 'T12:00').getDay()), blank = rows.length - placed.length
  return <div className="timeline"><div className="cal-head"><div className="choices small">{(['day', 'week', 'month'] as const).map(z => <button key={z} aria-pressed={z === zoom} onClick={() => save({ zoom: z })}>{{ day: 'Days', week: 'Weeks', month: 'Months' }[z]}</button>)}</div><button onClick={() => box.current?.scrollTo({ left: Math.max(0, x(today) - 160), behavior: 'smooth' })}>Today</button>{blank > 0 && <span className="muted">{blank} without a date</span>}</div>
    <div className="tl" ref={box}><div className="tl-in" style={{ width: total * w }}>
      <div className="tl-months">{months.map(([k, n]) => <span key={k} style={{ width: n * w }}><b>{n * w > 60 ? new Date(k + '-15T12:00').toLocaleDateString(undefined, { month: n * w > 110 ? 'long' : 'short', year: 'numeric' }) : ''}</b></span>)}</div>
      {zoom !== 'month' && <div className="tl-days">{days.map(d => { const n = new Date(d + 'T12:00'); return <span key={d} className={d === today ? 'now' : ''} style={{ width: w }}>{zoom === 'day' || n.getDay() === 1 ? n.getDate() : ''}</span> })}</div>}
      <div className="tl-rows" style={{ height: Math.max(placed.length, 3) * H }}>
        {zoom === 'day' && days.map((d, i) => weekend(d) && <i key={d} className="weekend" style={{ left: i * w, width: w }} />)}<i className="tl-now" style={{ left: x(today) + w / 2 }} />
        <svg className="tl-links" width={total * w} height={placed.length * H} aria-hidden="true">{links.map(([p, r]) => { const down = at.get(r.id)! > at.get(p.id)!, x1 = x(moved(p)[1]) + Math.max(w - 16, w / 3), y1 = at.get(p.id)! * H + H / 2 + (down ? 15 : -15), x2 = x(moved(r)[0]), y2 = at.get(r.id)! * H + H / 2, late = moved(r)[0] <= moved(p)[1]; return <g key={p.id + r.id} className={late ? 'late' : ''}><path d={x2 >= x1 + 8 ? `M${x1} ${y1}V${y2}H${x2 - 5}` : `M${x1} ${y1}v${down ? 5 : -5}H${x2 - 12}V${y2}h7`} /><path className="tip" d={`M${x2} ${y2}l-6 -4v8z`} /></g> })}</svg>
        {placed.map((r, i) => { const [s, e] = moved(r), wide = (daysBetween(s, e) + 1) * w, fits = wide > titleOf(r).length * 7.5 + 20; return <div key={r.id} className={'tl-bar' + (isDone(db, r) ? ' done' : '') + (drag?.id === r.id ? ' held' : '')} style={{ left: x(s), width: Math.max(wide - 3, 8), top: i * H + 5 }}>
          <button aria-label={`${titleOf(r)}, ${showDate(s)}${e !== s ? ' to ' + showDate(e) : ''}`} title={`${titleOf(r)}\n${showDate(s)}${e !== s ? ' to ' + showDate(e) : ''}`} onPointerDown={ev => grab(ev, r, 'move')} onKeyDown={ev => nudge(ev, r)} onClick={ev => { if (off) open(r); ev.preventDefault() }}>{fits && titleOf(r)}</button>
          {!off && <><i className="grip l" onPointerDown={ev => grab(ev, r, 'start')} /><i className="grip r" onPointerDown={ev => grab(ev, r, 'end')} /></>}{!fits && <span className="tl-name">{titleOf(r)}</span>}</div> })}
      </div></div></div>
    {!space.readOnly && <button className="add-row" onClick={() => add({ [a.id]: today, ...(b && { [b.id]: addDays(today, 2) }) })}><Plus size={16} />New</button>}</div>
}
