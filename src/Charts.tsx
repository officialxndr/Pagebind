import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Settings2, Table2, Trash2 } from 'lucide-react'
import type { ChartSpec, Page, Space, View, Widget } from './space'
import { newId } from './config'
import { byOrder, dayOf, iso, isDay, isDone, isPerson, kindOf, passes, plain, propsOf, rowsFor, valueOf } from './values'
import { databases } from './cells'
import { Draw, Filters, type VP } from './Database'
import { Menu, openRow, TextField, titleOf } from './ui'

export interface Bucket { key: string; label: string; value: number | null; slot?: number }
const NONE = '\0none', fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 }), short = (n: number) => Math.abs(n) < 10000 ? fmt(n) : n.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })
const bump = (d: Date, by: string) => { if (by === 'day') d.setDate(d.getDate() + 1); else if (by === 'week') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1) }
const startOf = (s: string, by: string) => { const d = new Date(s + 'T12:00'); if (by === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); if (by === 'month') d.setDate(1); return iso(d) }

/** Sort rows into the bars, points or parts of a chart. */
export function buckets(space: Space, db: Page, rows: Page[], c: ChartSpec): { list: Bucket[]; time: boolean } {
  const s = space.snap, x = db.schema[c.x ?? ''], y = db.schema[c.y ?? ''], calc = y ? c.calc ?? 'count' : 'count', groups = new Map<string, number[]>(), time = !!x && kindOf(s, x, rows) === 'date', by = c.by ?? 'month'
  for (const r of rows) {
    const v = x ? valueOf(s, r, x) : r.title || 'Untitled', n = y ? valueOf(s, r, y) : 1, num = typeof n === 'number' ? n : typeof n === 'boolean' ? +n : null
    const keys: string[] = v === undefined || v === '' ? [x?.type === 'checkbox' ? 'no' : NONE] : time ? isDay(v) ? [startOf(dayOf(v), by)] : [NONE] : typeof v === 'boolean' ? [v ? 'yes' : 'no'] : [v].flat().map((i: any) => typeof i === 'object' ? i.name : String(i))
    for (const k of keys) { const g = groups.get(k) ?? []; if (calc === 'count') g.push(1); else if (num !== null) g.push(num); groups.set(k, g) }
  }
  const total = (k: string) => { const g = groups.get(k); if (!g?.length) return calc === 'avg' ? null : 0; const t = g.reduce((a, b) => a + b, 0); return calc === 'avg' ? t / g.length : t }
  if (time) {
    const days = [...groups.keys()].filter(k => k !== NONE).sort(), list: Bucket[] = []; if (!days.length) return { list, time }
    for (const d = new Date(days[0] + 'T12:00'); iso(d) <= days.at(-1)! && list.length < 4000; bump(d, by)) { const k = iso(d); list.push({ key: k, value: total(k), label: by === 'month' ? d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }) }
    return { list: list.slice(-120), time }
  }
  const label = (k: string) => k === NONE ? 'Not set' : x?.type === 'checkbox' || k === 'yes' || k === 'no' ? (k === 'yes' ? 'Yes' : 'No') : x && (isPerson(x) || ['select', 'multi', 'status', 'relation'].includes(x.type)) ? plain(s, x, [k]) || 'Unknown' : k
  const order = x?.options?.map(o => o.id) ?? (isPerson(x) ? Object.keys(s.people).sort() : [...groups.keys()].sort())
  const list = [...new Set([...(x?.options ? order : []), ...groups.keys()])].map(k => ({ key: k, label: label(k), value: total(k), slot: k === NONE ? -1 : order.indexOf(k) }))
  return { list: x?.options ? list : list.sort((a, b) => (b.value ?? 0) - (a.value ?? 0)), time }
}

function useWidth() { const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(600); useLayoutEffect(() => { const e = ref.current; if (!e) return; const o = new ResizeObserver(() => setW(e.clientWidth || 600)); o.observe(e); setW(e.clientWidth || 600); return () => o.disconnect() }, []); return [ref, w] as const }
function ticks(max: number, min = 0, whole = false) { const span = max - min || 1, raw = whole ? Math.max(1, span / 4) : span / 4, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max([1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw)!, 0), lo = Math.floor(min / step) * step, out: number[] = []; for (let v = lo; v < max + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6); return out }

function TimeChart({ list, line, what }: { list: Bucket[]; line: boolean; what: string }) {
  const [ref, w] = useWidth(), [at, setAt] = useState<number | null>(null), H = 240, left = 46, top = 12, base = H - 28, vals = list.map(b => b.value ?? 0)
  const t = ticks(Math.max(...vals, 0) || 1, Math.min(...vals, 0), vals.every(Number.isInteger)), y = (v: number) => base - (v - t[0]) / (t.at(-1)! - t[0]) * (base - top), slot = (w - left - 8) / list.length, x = (i: number) => left + slot * (i + 0.5), bw = Math.min(24, Math.max(2, slot - 2)), every = Math.ceil(56 / slot), zero = y(0)
  const path = list.reduce((d, b, i) => b.value === null ? d : d + `${i && list[i - 1].value !== null ? 'L' : 'M'}${x(i)} ${y(b.value)}`, ''), b = at === null ? null : list[at], last = list.findLastIndex(b => b.value !== null)
  const bar = (v: number, i: number) => { const h = Math.abs(y(v) - zero), r = Math.min(4, h, bw / 2), l = x(i) - bw / 2; return v >= 0 ? `M${l} ${zero}V${zero - h + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${zero}z` : `M${l} ${zero}V${zero + h - r}q0 ${r} ${r} ${r}h${bw - 2 * r}q${r} 0 ${r} ${-r}V${zero}z` }
  const move = (cx: number, el: Element) => setAt(Math.min(list.length - 1, Math.max(0, Math.floor((cx - el.getBoundingClientRect().left - left) / slot))))
  return <div className="plot" ref={ref}><svg width={w} height={H} role="img" tabIndex={0} aria-label={`${what}. ${list.length} points, from ${list[0].label} to ${list.at(-1)!.label}. Use the arrow keys to read each one.`} onPointerMove={e => move(e.clientX, e.currentTarget)} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setAt(a => Math.min(list.length - 1, Math.max(0, (a ?? (e.key === 'ArrowRight' ? -1 : list.length)) + (e.key === 'ArrowRight' ? 1 : -1)))) } }}>
    {t.map(v => <g key={v}><line x1={left} x2={w} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'gridline'} /><text x={left - 8} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
    {list.map((b, i) => i % every === 0 && <text key={b.key} x={x(i)} y={H - 8} textAnchor="middle">{b.label}</text>)}
    {line ? <><path d={path} className="line" />{at !== null && <line x1={x(at)} x2={x(at)} y1={top} y2={base} className="axis" />}{[last, at].map((i, n) => i !== null && i >= 0 && list[i].value !== null && <circle key={n} cx={x(i)} cy={y(list[i].value!)} r={4.5} className="dot" />)}</> : list.map((b, i) => !!b.value && <path key={b.key} d={bar(b.value, i)} className={'bar' + (at !== null && at !== i ? ' dim' : '')} />)}
    {list.length > 1 && line && last >= 0 && at === null && <text className="value" x={Math.min(x(last), w - 6)} y={y(list[last].value!) - 11} textAnchor="end">{short(list[last].value!)}</text>}</svg>
    {b && <div className="tip-box" role="status" style={{ left: Math.min(Math.max(x(at!), 70), w - 70), top: y(b.value ?? 0) < 62 ? y(b.value ?? 0) + 14 : y(b.value ?? 0) - 58 }}><b>{b.value === null ? 'None' : fmt(b.value)}</b><span>{b.label}</span></div>}</div>
}
const Bars = ({ list }: { list: Bucket[] }) => { const max = Math.max(...list.map(b => Math.abs(b.value ?? 0)), 0) || 1, sum = list.reduce((a, b) => a + (b.value ?? 0), 0); return <div className="bars">{list.map(b => <div key={b.key} title={`${b.label}: ${b.value === null ? 'none' : fmt(b.value)}${sum > 0 && b.value ? `, ${Math.round(b.value / sum * 100)}% of the total` : ''}`}><span className="clip">{b.label}</span><span className="track">{!!b.value && <i style={{ width: `${Math.abs(b.value) / max * 100}%` }} />}<b>{b.value === null ? '' : short(b.value)}</b></span></div>)}</div> }
function Share({ list, what }: { list: Bucket[]; what: string }) {
  const [on, setOn] = useState(''), big = list.filter(b => (b.value ?? 0) > 0 && (b.slot ?? 0) < 8), rest = list.filter(b => (b.value ?? 0) > 0 && (b.slot ?? 0) >= 8)
  const parts = [...big, ...(rest.length ? [{ key: 'other', label: 'Other', value: rest.reduce((a, b) => a + b.value!, 0), slot: -1 }] : [])], sum = parts.reduce((a, b) => a + b.value!, 0), pct = (v: number) => `${Math.round(v / sum * 100)}%`
  return <div className="share"><div className="share-bar" role="img" aria-label={`${what}: ${parts.map(p => `${p.label} ${pct(p.value!)}`).join(', ')}`}>{parts.map(p => <span key={p.key} title={`${p.label}: ${fmt(p.value!)}, ${pct(p.value!)}`} className={(on && on !== p.key ? 'dim ' : '') + 's' + p.slot} style={{ flexGrow: p.value! }} onPointerEnter={() => setOn(p.key)} onPointerLeave={() => setOn('')}>{p.value! / sum > 0.09 && pct(p.value!)}</span>)}</div>
    <ul>{parts.map(p => <li key={p.key} onPointerEnter={() => setOn(p.key)} onPointerLeave={() => setOn('')}><i className={'s' + p.slot} />{p.label}<span className="muted">{fmt(p.value!)}{p.value! / sum <= 0.09 && `, ${pct(p.value!)}`}</span></li>)}</ul></div>
}

export function Chart({ space, db, rows, spec }: { space: Space; db: Page; rows: Page[]; spec: ChartSpec }) {
  const [table, setTable] = useState(false), { list, time } = buckets(space, db, rows, spec), y = db.schema[spec.y ?? ''], x = db.schema[spec.x ?? ''], calc = y ? spec.calc ?? 'count' : 'count', what = `${calc === 'count' ? 'Number of rows' : `${calc === 'sum' ? 'Total' : 'Average'} ${y.name.toLowerCase()}`}${x ? ` by ${x.name.toLowerCase()}` : ''}`
  if (!list.length || list.every(b => !b.value)) return <p className="muted pad">There is nothing to chart yet.</p>
  const shown = time ? list : list.slice(0, 40)
  return <div className="chart"><div className="chart-top"><span className="muted">{what}</span><button className="soft" aria-pressed={table} onClick={() => setTable(!table)}><Table2 size={15} />{table ? 'Show chart' : 'Show numbers'}</button></div>
    {table ? <div className="scroll"><table className="numbers"><thead><tr><th>{x?.name ?? 'Name'}</th><th>{calc === 'count' ? 'Rows' : `${calc === 'sum' ? 'Total' : 'Average'} ${y.name}`}</th></tr></thead><tbody>{list.map(b => <tr key={b.key}><td>{b.label}</td><td>{b.value === null ? '' : fmt(b.value)}</td></tr>)}</tbody></table></div>
      : spec.kind === 'share' && !time && calc !== 'avg' ? <Share list={shown} what={what} /> : time ? <TimeChart list={shown} line={spec.kind === 'line'} what={what} /> : <Bars list={shown} />}</div>
}
export const ChartView = ({ space, db, rows, view }: VP) => <Chart space={space} db={db} rows={rows} spec={view.chart ?? { kind: 'bar' }} />

export function ChartOptions({ db, spec, save }: { db: Page; spec: ChartSpec; save: (c: ChartSpec) => void }) {
  const props = propsOf(db).filter(p => p.type !== 'button' && p.type !== 'files'), nums = props.filter(p => ['number', 'formula', 'rollup', 'checkbox'].includes(p.type)), put = (p: Partial<ChartSpec>) => save({ ...spec, ...p }), date = ['date', 'created', 'edited', 'formula', 'rollup'].includes(db.schema[spec.x ?? '']?.type)
  return <><label className="field">Kind<select value={spec.kind} onChange={e => put({ kind: e.target.value as ChartSpec['kind'] })}><option value="bar">Bars</option><option value="line">Line, for dates</option><option value="share">Shares of the whole</option></select></label>
    <label className="field">For each<select value={spec.x ?? ''} onChange={e => put({ x: e.target.value || undefined })}><option value="">Row</option>{props.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {date && <label className="field">Dates by<select value={spec.by ?? 'month'} onChange={e => put({ by: e.target.value as any })}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select></label>}
    <label className="field">Show<select value={spec.y ? `${spec.calc}:${spec.y}` : ''} onChange={e => { const [calc, y] = e.target.value.split(':'); put(y ? { calc: calc as any, y } : { calc: undefined, y: undefined }) }}><option value="">Number of rows</option>{nums.map(p => <optgroup key={p.id} label={p.name}><option value={'sum:' + p.id}>Total {p.name}</option><option value={'avg:' + p.id}>Average {p.name}</option></optgroup>)}</select></label></>
}

// ---------------------------------------------------------------- dashboards
function figure(space: Space, db: Page, rows: Page[], w: Widget) {
  if (w.calc === 'done') return { v: rows.length ? `${Math.round(rows.filter(r => isDone(db, r)).length / rows.length * 100)}%` : '0%', note: `${rows.filter(r => isDone(db, r)).length} of ${rows.length}` }
  const p = db.schema[w.of ?? '']; if (!w.calc || w.calc === 'count' || !p) return { v: short(rows.length), note: rows.length === 1 ? 'row' : 'rows' }
  const l = rows.map(r => valueOf(space.snap, r, p)).filter((v): v is number => typeof v === 'number'), t = l.reduce((a, b) => a + b, 0)
  return { v: w.calc === 'avg' ? (l.length ? short(t / l.length) : 'None') : short(t), note: `${w.calc === 'avg' ? 'average' : 'total'} ${p.name.toLowerCase()}` }
}
export function Dashboard({ space, db: home, view, save }: VP) {
  const list = view.widgets ?? [], snap = space.snap, put = (id: string, p: Partial<Widget>) => save({ widgets: list.map(w => w.id === id ? { ...w, ...p } : w) }), swap = (i: number, j: number) => { const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; save({ widgets: n }) }
  return <div className="dash">{list.map((w, i) => { const db = snap.pages[w.db], gone = !db || db.trashed, all = gone ? [] : Object.values(snap.pages).filter(r => r.parent === db.id && r.kind === 'row' && !r.trashed).sort((a, b) => a.order - b.order), rows = gone ? [] : all.filter(r => passes(snap, db, r, w.filters)), v = db?.views[w.view ?? '']
    return <section key={w.id} className={'widget ' + w.kind + (w.wide || w.kind === 'view' ? ' two' : '')}><header><h3>{w.title}</h3>{!space.readOnly && <Menu className="ghost-btn" title={`Edit ${w.title}`} width={320} label={<Settings2 size={16} />}>{close => <WidgetSettings space={space} w={w} put={p => put(w.id, p)}><div className="sep" />{i > 0 && <button className="item" onClick={() => swap(i, i - 1)}><ChevronLeft size={16} />Move earlier</button>}{i < list.length - 1 && <button className="item" onClick={() => swap(i, i + 1)}><ChevronRight size={16} />Move later</button>}<button className="item danger" onClick={() => { close(); save({ widgets: list.filter(x => x.id !== w.id) }) }}><Trash2 size={16} />Remove</button></WidgetSettings>}</Menu>}</header>
      {gone ? <p className="muted">Its database was deleted.</p> : w.kind === 'number' ? (() => { const f = figure(space, db, rows, w); return <div className="figure"><b>{f.v}</b><span className="muted">{f.note}</span></div> })()
        : w.kind === 'chart' ? <Chart space={space} db={db} rows={rows} spec={w.chart ?? { kind: 'bar' }} />
        : v && v.type !== 'dashboard' ? <Draw space={space} db={db} view={v} rows={rowsFor(snap, db, v, rows)} props={propsOf(db).filter(p => !v.hidden?.includes(p.id))} save={p => space.setView(db.id, { ...v, ...p } as View)} add={(props = {}, open = true, more = {}) => { const r = space.add({ parent: db.id, kind: 'row', props, ...more }); if (open) openRow(space.id, r); return r }} /> : <p className="muted">Choose which view to show.</p>}</section> })}
    {!space.readOnly && <Menu className="add-widget" title="Add a widget" width={200} label={<><Plus size={18} />Add a widget</>}>{close => ([['number', 'Number'], ['chart', 'Chart'], ['view', 'Another view']] as const).map(([kind, n]) => <button key={kind} className="item" onClick={() => { close(); save({ widgets: [...list, { id: newId(), kind, title: n, db: home.id, ...(kind === 'number' && { calc: 'count' as const }), ...(kind === 'chart' && { chart: { kind: 'bar' as const }, wide: true }), ...(kind === 'view' && { view: byOrder(home.views).find(v => v.type !== 'dashboard')?.id }) }] }) }}>{n}</button>)}</Menu>}</div>
}
function WidgetSettings({ space, w, put, children }: { space: Space; w: Widget; put: (p: Partial<Widget>) => void; children: React.ReactNode }) {
  const db = space.snap.pages[w.db], nums = db ? propsOf(db).filter(p => ['number', 'formula', 'rollup'].includes(p.type)) : []
  return <><label className="field">Title<TextField value={w.title} onSave={v => v.trim() && put({ title: v.trim() })} /></label>
    <label className="field">From<select value={w.db} onChange={e => { const d = space.snap.pages[e.target.value]; put({ db: d.id, of: undefined, filters: undefined, chart: w.kind === 'chart' ? { kind: 'bar' } : undefined, view: byOrder(d.views).find(v => v.type !== 'dashboard')?.id }) }}>{databases(space).map(d => <option key={d.id} value={d.id}>{titleOf(d)}</option>)}</select></label>
    {db && w.kind === 'number' && <label className="field">Show<select value={w.of ? `${w.calc}:${w.of}` : w.calc ?? 'count'} onChange={e => { const [calc, of] = e.target.value.split(':'); put({ calc: calc as Widget['calc'], of }) }}><option value="count">Number of rows</option><option value="done">Percent done</option>{nums.map(p => <optgroup key={p.id} label={p.name}><option value={'sum:' + p.id}>Total {p.name}</option><option value={'avg:' + p.id}>Average {p.name}</option></optgroup>)}</select></label>}
    {db && w.kind === 'chart' && <ChartOptions db={db} spec={w.chart ?? { kind: 'bar' }} save={chart => put({ chart })} />}
    {db && w.kind === 'view' && <label className="field">View<select value={w.view ?? ''} onChange={e => put({ view: e.target.value })}>{byOrder(db.views).filter(v => v.type !== 'dashboard').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>}
    {w.kind !== 'view' && <label className="item"><input type="checkbox" className="check" checked={!!w.wide} onChange={e => put({ wide: e.target.checked || undefined })} />Wide</label>}
    {db && <><h4>Only rows where</h4><Filters space={space} db={db} filters={w.filters ?? []} save={filters => put({ filters })} /></>}{children}</>
}
