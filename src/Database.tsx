import { flushSync } from 'react-dom'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftToLine, ArrowRightToLine, ArrowUpDown, CalendarDays, ArrowDownAZ, ArrowUpAZ, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Copy, CornerDownRight, Flag, GalleryVerticalEnd, GanttChart, LayoutDashboard, EyeOff, LayoutTemplate, List, ListFilter, MapPinned, Newspaper, Plus, Search, Settings2, Star, Table2, TextCursorInput, Trash2, X, MoreHorizontal } from 'lucide-react'
import { COLORS, inTrash, kids, useSnap, type FileRef, type Filter, type Option, type Stage, type Page, type Prop, type PropType, type Sort, type Space, type View, type ViewType } from './space'
import { intoWeek, newId } from './config'
import { byTouch, isPhone } from './phone'
import { pageState, useTexts } from './local'
import { addDays, bucketsOf, byBucket, byOrder, byStage, guessStage, newOption, STAGES, canRegroup, clock, COMPUTED, dayOf, defaults, hueOf, iso, isDay, daysBetween, endOf, isDone, isPerson, kindOf, onDay, plain, propsOf, ready, regrouped, rowsFor, showDate, sortsOf, sprintsOf, startOf, statusProp, sumsFor, SUMS, sumUp, valueOf, type Bucket } from './values'
import { AddProp, Avatar, Cell, Chip, PropHead, relate, Show, Wrap } from './cells'
import { Automations, templatesOf } from './actions'
import { CoverOf } from './covers'
import { copyBody } from './templates'
import { Handle, PickedBar, useRows, type Rows, RowMenu } from './rows'
import { Dialog, Glyph, go, Icon, Menu, openRow, Resizer, rightClick, startDrag, TextField, titleOf, toast, trashPage } from './ui'
import { arrows, pasteCells, readCells } from './sheet'
import { Timeline } from './Timeline'
import { ChartView, Dashboard } from './Charts'
import { Feed } from './Feed'
import { FormView } from './FormView'
import { More, useSome } from './some'
import { ShareLink } from './share'
import { ViewIcon, ViewMenu, ViewPanel, type Switch } from './ViewSettings'

const MapView = lazy(() => import('./MapView'))
export const VIEWS: Record<ViewType, [string, typeof Table2]> = { table: ['Table', Table2], board: ['Board', Columns3], timeline: ['Timeline', GanttChart], calendar: ['Calendar', CalendarDays], list: ['List', List], gallery: ['Gallery', GalleryVerticalEnd], feed: ['Feed', Newspaper], chart: ['Chart', ChartColumn], dashboard: ['Dashboard', LayoutDashboard], form: ['Form', TextCursorInput], map: ['Map', MapPinned] }
const OPS: Record<Filter['op'], string> = { is: 'is', not: 'is not', has: 'contains', more: 'is more than', less: 'is less than', today: 'is today', past: 'is in the past', next: 'is in the next', last: 'was in the last', week: 'is this week', month: 'is this month', current: 'is the current sprint', empty: 'is empty', filled: 'is not empty' }
const FITS: Record<ReturnType<typeof kindOf>, Filter['op'][]> = { text: ['has', 'is', 'not', 'empty', 'filled'], number: ['is', 'not', 'more', 'less', 'empty', 'filled'], date: ['is', 'today', 'week', 'month', 'next', 'last', 'past', 'more', 'less', 'empty', 'filled'], pick: ['is', 'not', 'has', 'empty', 'filled'], check: ['is'] }

export interface VP { space: Space; db: Page; view: View; rows: Page[]; props: Prop[]; add: (p?: Record<string, any>, open?: boolean, more?: Partial<Page>) => string; save: (p: Partial<View>) => void; /** Picking and moving rows. Not used inside dashboards. */ ctl?: Rows }

export function firstView(space: Space, db: Page, type: ViewType, views: View[]): View {
  const props = propsOf(db), find = (...t: PropType[]) => props.find(p => t.includes(p.type))?.id, v: View = { id: newId(), name: VIEWS[type][0], type, order: Math.max(0, ...views.map(x => x.order)) + 1 }
  if (type === 'board') v.group = find('status', 'select', 'person')
  if (type === 'calendar') v.date = find('date')
  if (type === 'timeline') { const d = props.filter(p => p.type === 'date'); v.date = d[0]?.id; v.end = d[1]?.id; v.push = true; v.zoom = 'day'; v.dep = props.find(p => p.type === 'relation' && p.to === db.id && !p.reverse)?.id }
  if (type === 'chart') v.chart = { kind: 'bar', x: find('status', 'select', 'multi', 'person', 'checkbox', 'date') }
  if (type === 'map') { v.place = find('place'); if (!v.place) { const id = newId(); space.setSchema(db.id, { id, name: 'Place', type: 'place', order: Math.max(0, ...props.map(p => p.order)) + 1 }); v.place = id } }
  if (type === 'dashboard') { const st = statusProp(db); v.widgets = [{ id: newId(), kind: 'number', title: 'All items', db: db.id, calc: 'count' }, ...(st ? [{ id: newId(), kind: 'number' as const, title: 'Done', db: db.id, calc: 'done' as const }] : []), { id: newId(), kind: 'chart', title: st ? `By ${st.name.toLowerCase()}` : 'Items', db: db.id, chart: { kind: 'bar', x: st?.id }, wide: true }] }
  return v
}

/** Make a row from one of the database's templates, with its text already in place. */
export async function rowFrom(space: Space, db: Page, template: Page, props: Record<string, any> = {}) {
  const id = space.add({ parent: db.id, kind: 'row', title: template.title, icon: template.icon, cover: template.cover, credit: template.credit, props: { ...template.props, ...props } })
  await copyBody(space, template.id, id); return id
}

/** The view last open in each database, on this device. */
const LAST = 'homeleaf-views', lastViews = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(LAST) ?? '{}') } catch { return {} } }
export function Database({ space, id, own, source }: { space: Space; id: string; /** For a linked database: only the views made there. */ own?: string; /** On a page: looks at another database from here on. */ source?: Switch }) {
  const snap = useSnap(space), db = snap.pages[id], off = space.readOnly, fixed = off || !!snap.pages[id]?.locked, [autos, setAutos] = useState(false), [feed, setFeed] = useState<View | null>(null)
  const every = byOrder(db.views), mine = own ? every.filter(v => v.own === own) : [], linked = mine.length > 0, views = linked ? mine : every.filter(v => !v.own), key = linked ? own! : id, [picked, choose] = useState(() => lastViews()[key] ?? ''), setPicked = (v: string) => { choose(v); if (!space.guest) try { const { [key]: _, ...rest } = lastViews(); localStorage.setItem(LAST, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-300), [key, v]]))) } catch { /* no room: only not remembered */ } }, view = views.find(v => v.id === picked) ?? views[0]
  const all = useMemo(() => Object.values(snap.pages).filter(p => p.parent === id && p.kind === 'row' && !p.trashed).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)), [snap, id])
  const [q, setQ] = useState<string | null>(null), find = q?.trim().toLowerCase() ?? ''
  const rows = useMemo(() => { if (!view) return []; const l = rowsFor(snap, db, view, all); return find ? l.filter(r => titleOf(r).toLowerCase().includes(find) || Object.values(db.schema).some(p => plain(snap, p, valueOf(snap, r, p)).toLowerCase().includes(find))) : l }, [snap, db, view, all, find]), ctl = useRows(space, db, view, rows), [tabOver, setTabOver] = useState('')
  useEffect(() => { const f = () => { const v = /\/\/v-(\w+)$/.exec(location.hash)?.[1]; if (v && space.snap.pages[id]?.views[v]) setPicked(v) }; f(); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [id]) // a link to one view
  if (!view) return <button className="btn" onClick={() => space.setView(id, { id: newId(), name: 'Table', type: 'table', order: 1 })}>Add a view</button>
  const props = propsOf(db), save = (p: Partial<View>) => fixed ? toast('This database is locked, so its views stay as they are.', ...(off ? [] : [{ label: 'Unlock', run: () => space.set(id, { locked: undefined }) }])) : space.setView(id, { ...view, ...p }), temps = templatesOf(space, id)
  const shown = props.filter(p => !view.hidden?.includes(p.id)), plainView = !['form', 'dashboard'].includes(view.type), live = view.filters?.filter(f => !f.ask || ready(f)).length
  const add: VP['add'] = (props = {}, openIt = true, more = {}) => { const t = temps.find(t => t.id === db.start), r = space.add({ parent: id, kind: 'row', ...(t && { title: t.title, icon: t.icon, cover: t.cover, credit: t.credit }), props: { ...t?.props, ...defaults(space.snap, db, view.filters), ...props }, ...more }); if (t) void copyBody(space, t.id, r); if (openIt) openRow(space.id, r, view); return r }
  const viewMenu = (e: React.MouseEvent, v: View) => { if (!fixed) rightClick(e, 310, close => <ViewMenu space={space} db={id} view={v.id} close={close} show={setPicked} autos={() => { close(); setAutos(true) }} feed={setFeed} source={source} />) }
  const dragTab = (e: React.PointerEvent, v: View) => { if (fixed) return; const key = 'tab' + id, near = (el: HTMLElement | null) => el?.dataset.drop === key && el.dataset.id !== v.id
    startDrag(e, (el, _y, x) => setTabOver(near(el) ? el!.dataset.id + (x > 0.5 ? ' after' : ' before') : ''), (el, _y, x) => { if (near(el)) arrange(views, v.id, el.dataset.id!, x > 0.5).forEach((w, i) => { if (w.order !== i + 1) space.setView(id, { ...w, order: i + 1 }) }) }) }
  return <div className="db" ref={ctl.box}>{source && !view.untitled && <button className="embed-title" data-page-link={id} onClick={() => go(space.id, id)}><Icon page={db} />{titleOf(db)}</button>}
    <div className="db-bar"><div className="tabs" role="group" aria-label="Views">{views.map(v => { return <button key={v.id} data-drop={'tab' + id} data-id={v.id} className={tabOver.startsWith(v.id) ? 'drop' + tabOver.slice(v.id.length).replace(' ', '-') : undefined} aria-pressed={v.id === view.id} title={v.id === view.id && !fixed ? 'Click or right-click to change this view' : undefined} onPointerDown={e => dragTab(e, v)} onContextMenu={e => viewMenu(e, v)} onClick={e => v.id === view.id ? viewMenu(e, v) : setPicked(v.id)}><ViewIcon view={v} />{v.name}</button> })}
      {!fixed && <Menu className="ghost-btn" title="Add a view" width={190} label={<Plus size={17} />}>{close => (Object.keys(VIEWS) as ViewType[]).map(t => { const [n, I] = VIEWS[t]; return <button key={t} className="item" onClick={() => { const v = { ...firstView(space, db, t, views), ...(linked && { own }) }; space.setView(id, v); setPicked(v.id); close() }}><I size={16} />{n}</button> })}</Menu>}</div>
      {!off && <div className="ops">
        {plainView && !fixed && <><Menu width={340} title="Filter" className={live ? 'on' : ''} label={<><ListFilter size={16} /><span>Filter{live ? ` (${live})` : ''}</span></>}>{() => <Filters space={space} db={db} filters={view.filters ?? []} save={filters => save({ filters })} any={view.any} setAny={any => save({ any: any || undefined })} />}</Menu>
          {!['chart', 'map', 'calendar'].includes(view.type) && <Menu title="Sort" width={300} className={sortsOf(view).length ? 'on' : ''} label={<><ArrowUpDown size={16} /><span>Sort{sortsOf(view).length > 1 ? ` (${sortsOf(view).length})` : ''}</span></>}>{close => <Sorts props={props} list={sortsOf(view)} save={sorts => { save({ sort: undefined, sorts: sorts.length ? sorts : undefined }); if (!sorts.length) close() }} />}</Menu>}</>}
        {plainView && (q === null ? <button aria-label="Search in this view" title="Search in this view" onClick={() => setQ('')}><Search size={16} /></button> : <span className="db-find"><Search size={15} /><input autoFocus aria-label="Search in this view" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setQ(null) } }} onBlur={() => !q && setQ(null)} /><button aria-label="Close search" onMouseDown={e => e.preventDefault()} onClick={() => setQ(null)}><X size={14} /></button></span>)}
        {!fixed && <Menu width={320} title="View settings" label={<Settings2 size={16} />}>{close => <ViewPanel space={space} db={id} view={view.id} close={close} show={setPicked} autos={() => { close(); setAutos(true) }} feed={setFeed} source={source} />}</Menu>}
        <div className="new-row"><button className="btn" onClick={() => add()}><Plus size={16} />New</button><Menu className="btn" title="New from a template" width={250} label={<ChevronDown size={16} />}>{close => <>{!!temps.length && <h4>Templates</h4>}{temps.map(t => <div key={t.id} className="pick"><button className="item" onClick={async () => { close(); openRow(space.id, await rowFrom(space, db, t, defaults(space.snap, db, view.filters)), view) }}><Icon page={t} size={16} />{titleOf(t)}</button><button className={'ghost-btn star' + (db.start === t.id ? ' on' : '')} aria-pressed={db.start === t.id} aria-label={`Start every new item from ${titleOf(t)}`} title={db.start === t.id ? 'Every new item starts from this. Click to stop.' : 'Start every new item from this'} onClick={() => space.set(id, { start: db.start === t.id ? undefined : t.id })}><Star size={15} /></button><button className="ghost-btn" aria-label={`Edit template ${titleOf(t)}`} onClick={() => { close(); go(space.id, t.id) }}><Settings2 size={15} /></button></div>)}
          <button className="item" onClick={() => { close(); go(space.id, space.add({ parent: id, kind: 'template', title: 'New template' })) }}><LayoutTemplate size={16} />New template for this database</button></>}</Menu></div></div>}
    </div>
    {plainView && !fixed && <Rules space={space} db={db} view={view} save={save} />}
    {db.sprint && plainView && <SprintBar space={space} db={db} />}
    <Suspense fallback={<div className="editor-wait" />}><Draw {...{ space, db, view, rows, props: shown, add, save, ctl }} /></Suspense>
    {plainView && !!all.length && !rows.length && <p className="muted pad">{find ? `Nothing in this view matches “${q}”.` : 'No rows match this filter.'}</p>}
    {!!ctl.picked.length && !off && <PickedBar space={space} db={db} picked={ctl.picked} clear={ctl.clear} />}
    {feed && <ShareLink kind="calendar" space={space} page={id} view={feed.id} name={`${titleOf(db)}, ${feed.name}`} onClose={() => setFeed(null)} />}
    {autos && <Automations space={space} db={db} onClose={() => setAutos(false)} />}
  </div>
}
/** One view, drawn. Dashboards use this too. */
export function Draw(p: VP) {
  const V = { table: TableView, board: Board, list: ListView, gallery: Gallery, calendar: Calendar, timeline: Timeline, chart: ChartView, form: FormView, map: MapView, dashboard: Dashboard, feed: Feed }[p.view.type]
  return <V {...p} />
}

export function Sorts({ props, list, save }: { props: Prop[]; list: Sort[]; save: (l: Sort[]) => void }) {
  const all = [{ id: 'title', name: 'Name' }, ...props.filter(p => p.type !== 'button')], rest = all.filter(p => !list.some(s => s.prop === p.id)), [more, setMore] = useState(false)
  if (!list.length || more) return <>{more && <button className="item" onClick={() => setMore(false)}><ChevronLeft size={16} />Back</button>}<h4>Sort by</h4>{rest.map(p => <button key={p.id} className="item" onClick={() => { save([...list, { prop: p.id }]); setMore(false) }}>{p.name}</button>)}</>
  const put = (i: number, s: Partial<Sort>) => save(list.map((x, j) => j === i ? { ...x, ...s } : x))
  return <>{list.map((s, i) => <div key={s.prop} className="sort-line"><select aria-label="Sort by" value={s.prop} onChange={e => put(i, { prop: e.target.value })}>{all.filter(p => p.id === s.prop || rest.includes(p)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    <select aria-label="Order" value={s.desc ? 'desc' : 'asc'} onChange={e => put(i, { desc: e.target.value === 'desc' || undefined })}><option value="asc">Ascending</option><option value="desc">Descending</option></select><button className="ghost-btn" aria-label="Remove sort" onClick={() => save(list.filter((_, j) => j !== i))}><X size={16} /></button></div>)}
    {!!rest.length && <button className="item" onClick={() => setMore(true)}><Plus size={16} />Then sort by</button>}<button className="item" onClick={() => save([])}><Trash2 size={16} />Clear sort</button></>
}

const picksFor = (space: Space, p: Prop | undefined, k: string): { id: string; name: string; color?: string }[] => k === 'check' ? [{ id: 'yes', name: 'Ticked' }, { id: 'no', name: 'Not ticked' }] : isPerson(p) ? [{ id: 'me', name: 'Me' }, ...Object.values(space.snap.people).map(({ id, name }) => ({ id, name }))] : p?.type === 'relation' ? kids(space.snap, p.to ?? '').map(r => ({ id: r.id, name: titleOf(r) })) : p?.options ?? []
/** What the view leaves out and how it is ordered, in words. Each part opens on its own. Filters that came from Notion without what they look for ask for it here. */
function Rules({ space, db, view, save }: { space: Space; db: Page; view: View; save: (p: Partial<View>) => void }) {
  const fs = view.filters ?? [], here = (f: { prop: string }) => f.prop === 'title' || !!db.schema[f.prop], l = fs.filter(f => here(f) && (ready(f) || f.ask)), sorts = ['chart', 'map', 'calendar'].includes(view.type) ? [] : sortsOf(view).filter(here); if (!l.length && !sorts.length) return null
  const put = (f: Filter, n: Filter[]) => save({ filters: fs.flatMap(x => x === f ? n : [x]) }), nameOf = (id: string) => db.schema[id]?.name ?? 'Name', first = l.findIndex(f => !ready(f)), props = propsOf(db)
  const says = (f: Filter, p: Prop | undefined, k: string) => k === 'check' ? `${nameOf(f.prop)}: ${(f.value === 'yes') === (f.op === 'is') ? 'ticked' : 'not ticked'}` : `${nameOf(f.prop)} ${(k === 'date' && { more: 'is after', less: 'is before' }[f.op as string]) || OPS[f.op]}${f.op === 'next' || f.op === 'last' ? ` ${f.value || 7} days` : ['empty', 'filled', 'today', 'past', 'week', 'month', 'current'].includes(f.op) ? '' : ' ' + (f.op !== 'has' && picksFor(space, p, k).find(o => o.id === f.value)?.name || (k === 'date' && isDay(f.value) ? showDate(f.value) : f.value))}`
  return <div className="rules">{!!sorts.length && <Menu className="rule" width={300} title="Change the order" label={<><ArrowUpDown size={14} /><span>{sorts.map(s => nameOf(s.prop)).join(', then ')}</span>{sorts.length < 2 && (sorts[0].desc ? <ArrowDownAZ size={14} /> : <ArrowUpAZ size={14} />)}</>}>{close => <Sorts props={props} list={sortsOf(view)} save={sorts => { save({ sort: undefined, sorts: sorts.length ? sorts : undefined }); if (!sorts.length) close() }} />}</Menu>}
    {l.map((f, i) => { const p = db.schema[f.prop], k = p ? kindOf(space.snap, p) : 'text', set = ready(f), name = nameOf(f.prop), picks = !set && (k === 'pick' || k === 'check') ? picksFor(space, p, k) : []
      return <span key={f.prop + i} className="rule-box">{view.any && i > 0 ? <i>or</i> : i === first && !set && <span className="muted">Show only</span>}<Menu className={'rule' + (set ? ' set' : ' ask')} width={picks.length ? 230 : 340} title={set ? `Change this filter: ${says(f, p, k)}` : `Choose what ${name} must be`} label={<><span>{set ? says(f, p, k) : `${name}: choose`}</span><ChevronDown size={14} /></>}>{close => picks.length ? <div className="unset-list">{picks.map(o => <button key={o.id} className="item" onClick={() => { put(f, [{ prop: f.prop, op: f.op, value: o.id }]); close() }}>{o.color ? <span className={`chip c-${o.color}`}>{o.name}</span> : o.name}</button>)}</div> : <Filters space={space} db={db} filters={[f]} save={n => { put(f, n); if (!n.length) close() }} alone />}</Menu>{!set && <button className="ghost-btn" aria-label={`Do not filter by ${name}`} title="Remove this filter" onClick={() => put(f, [])}><X size={14} /></button>}</span> })}</div>
}

export function Filters({ space, db, filters: fs, save, any, setAny, alone }: { /** One filter by itself, so no more can be added. */ alone?: boolean; space: Space; db: Page; filters: Filter[]; save: (f: Filter[]) => void; any?: boolean; setAny?: (any: boolean) => void }) {
  const props = propsOf(db).filter(p => p.type !== 'button'), put = (i: number, f: Partial<Filter>) => save(fs.map((x, j) => j === i ? { ...x, ...f } : x)), rows = useMemo(() => Object.values(space.snap.pages).filter(r => r.parent === db.id && r.kind === 'row').slice(0, 30), [space.snap, db.id])
  const kind = (id: string) => db.schema[id] ? kindOf(space.snap, db.schema[id], rows) : 'text', first = (props.find(p => p.type === 'status') ?? props.find(p => p.type === 'select'))?.id ?? 'title'
  return <div className="filters">{setAny && fs.length > 1 && <label className="match">Rows must match<select aria-label="Match" value={any ? 'any' : 'all'} onChange={e => setAny(e.target.value === 'any')}><option value="all">every filter</option><option value="any">at least one</option></select></label>}{fs.map((f, i) => { const p = db.schema[f.prop], k = kind(f.prop), ops = FITS[k].concat(p && db.sprint?.prop === p.id ? ['current'] : [])
    const picks = picksFor(space, p, k)
    return <div key={i} className="filter"><select aria-label="Property" value={f.prop} onChange={e => put(i, { prop: e.target.value, value: undefined, op: FITS[kind(e.target.value)][0] })}><option value="title">Name</option>{props.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      <select aria-label="Condition" value={f.op} onChange={e => put(i, { op: e.target.value as Filter['op'] })}>{ops.map(o => <option key={o} value={o}>{k === 'date' ? { more: 'is after', less: 'is before' }[o as string] ?? OPS[o] : OPS[o]}</option>)}</select>
      <button aria-label="Remove filter" onClick={() => save(fs.filter((_, j) => j !== i))}><X size={16} /></button>
      {f.op === 'next' || f.op === 'last' ? <label className="days"><TextField live aria-label="Value" inputMode="numeric" placeholder="7" value={String(f.value ?? '')} onSave={v => put(i, { value: v })} />days</label>
        : !['empty', 'filled', 'today', 'past', 'week', 'month', 'current'].includes(f.op) && (f.op !== 'has' && (k === 'pick' || k === 'check')
        ? <select aria-label="Value" value={f.value ?? ''} onChange={e => put(i, { value: e.target.value })}><option value="">Choose…</option>{picks.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        : <TextField live aria-label="Value" type={k === 'date' ? 'date' : 'text'} value={f.value ?? ''} onSave={v => put(i, { value: v })} />)}
    </div> })}
    {!alone && <button className="item" onClick={() => save([...fs, { prop: first, op: first === 'title' ? 'has' : 'is' }])}><Plus size={16} />Add a filter</button>}</div>
}

/** A copy of the list with one thing moved next to another. */
export function arrange<T extends { id: string }>(list: T[], id: string, target: string, after: boolean) { const me = list.find(x => x.id === id)!, rest = list.filter(x => x.id !== id); rest.splice(rest.findIndex(x => x.id === target) + (after ? 1 : 0), 0, me); return rest }

// ---------------------------------------------------------------- sprints
export function startSprints(space: Space, db: Page) {
  const [start, end, goal, done, t, prop, v] = Array.from({ length: 7 }, newId), now = iso()
  space.quiet++
  const sdb = space.add({ parent: db.id, kind: 'db', title: `${titleOf(db)} sprints`, icon: '🏁', views: { [t]: { id: t, name: 'Table', type: 'table', order: 1 } }, schema: { [start]: { id: start, name: 'Starts', type: 'date', order: 1 }, [end]: { id: end, name: 'Ends', type: 'date', order: 2 }, [goal]: { id: goal, name: 'Goal', type: 'text', order: 3 }, [done]: { id: done, name: 'Finished', type: 'checkbox', order: 4 } } })
  space.add({ parent: sdb, kind: 'row', title: 'Sprint 1', props: { [start]: now, [end]: addDays(now, 13) } }); space.add({ parent: sdb, kind: 'row', title: 'Sprint 2', props: { [start]: addDays(now, 14), [end]: addDays(now, 27) } })
  space.setSchema(db.id, { id: prop, name: 'Sprint', type: 'relation', one: true, order: Math.max(0, ...propsOf(db).map(p => p.order)) + 1 })
  relate(space, space.snap.pages[db.id], space.snap.pages[db.id].schema[prop], sdb, 'Items')
  space.set(db.id, { sprint: { db: sdb, prop, start, end, done } })
  const st = propsOf(db).find(p => p.type === 'status') ?? propsOf(db).find(p => p.type === 'select'); space.setView(db.id, { id: v, name: 'Current sprint', type: st ? 'board' : 'table', group: st?.id, order: Math.max(0, ...byOrder(db.views).map(x => x.order)) + 1, filters: [{ prop, op: 'current' }] })
  space.quiet--; toast('Sprints are on. Sprint 1 starts today.')
}
function SprintBar({ space, db }: { space: Space; db: Page }) {
  const s = sprintsOf(space.snap, db), [ask, setAsk] = useState(false); if (!s) return null
  const c = s.current, items = c ? Object.values(space.snap.pages).filter(r => r.parent === db.id && r.kind === 'row' && !r.trashed && r.props[s.prop]?.includes(c.id)) : [], left = items.filter(r => !isDone(db, r))
  const next = () => s.next?.id ?? space.add({ parent: s.db, kind: 'row', title: `Sprint ${s.list.length + 1}`, props: { [s.start]: addDays(c?.props[s.end] ?? iso(), 1), [s.end]: addDays(c?.props[s.end] ?? iso(), 14) } })
  if (!c) return <div className="sprint"><Flag size={16} /><span>No sprint is planned.</span>{!space.readOnly && <button className="link" onClick={() => next()}>Plan one</button>}</div>
  const finish = (move: boolean) => {
    const to = move && left.length ? next() : ''; space.quiet++; space.edit(() => { space.setProp(c.id, s.done, true); if (to) for (const r of left) space.setProp(r.id, s.prop, [to]) }); space.quiet--; setAsk(false)
    toast(to ? `${titleOf(c)} is finished. ${left.length} unfinished moved to ${titleOf(space.snap.pages[to])}.` : `${titleOf(c)} is finished.`)
  }
  return <div className="sprint"><Flag size={16} /><button className="sprint-name" onClick={() => go(space.id, c.id)}>{titleOf(c)}</button><span className="muted">{c.props[s.start] && c.props[s.end] ? `${showDate(c.props[s.start])} to ${showDate(c.props[s.end])}` : 'No dates yet'}</span><span className="muted">{items.length - left.length} of {items.length} done</span>
    {!space.readOnly && <button className="link" onClick={() => setAsk(true)}>Finish sprint</button>}
    {ask && <Dialog className="finder ask" label="Finish sprint" onClose={() => setAsk(false)}><h2>Finish {titleOf(c)}?</h2><p>{items.length - left.length} of {items.length} items are done.{left.length ? ` What should happen to the ${left.length} unfinished?` : ''}</p><div className="choices">{left.length ? <><button className="btn" onClick={() => finish(true)}>Move to {s.next ? titleOf(s.next) : 'a new sprint'}</button><button className="btn plain" onClick={() => finish(false)}>Leave them here</button></> : <button className="btn" onClick={() => finish(false)}>Finish</button>}<button className="btn plain" onClick={() => setAsk(false)}>Cancel</button></div></Dialog>}</div>
}

// ---------------------------------------------------------------- views
const RowTitle = ({ space, row }: { space: Space; row: Page }) => <button className="row-title" onClick={() => openRow(space.id, row.id)}><Icon page={row} size={16} /><span>{titleOf(row)}</span></button>
const AddRow = ({ run, label = 'New row' }: { run: () => void; label?: string }) => <button className="add-row" onClick={run}><Plus size={16} />{label}</button>

interface Group { id: string; el: React.ReactNode; rows: Page[]; props: Record<string, any>; hue?: string }
/** Rows put in groups by a property. With several values, a row is in several groups. */
function groupsOf(space: Space, g: Prop | undefined, rows: Page[], keepEmpty: boolean, view: View): Group[] {
  if (!g) return [{ id: '', el: null, rows, props: {} }]
  const s = space.snap, into = new Map<string, Bucket & { rows: Page[] }>(), none: Page[] = [], blank = (id: string, name: string, at: number | string) => into.set(id, { id, name, at, rows: [] })
  if (keepEmpty) { if (g.type === 'person') Object.values(s.people).forEach(p => blank(p.id, p.name, p.name)); g.options?.forEach((o, i) => blank(o.id, o.name, i)); if (g.type === 'checkbox') { blank('no', '', 0); blank('yes', g.name, 1) } }
  for (const r of rows) { const l = bucketsOf(s, g, r, view); if (!l.length) none.push(r); for (const b of l) { const have = into.get(b.id); if (have) have.rows.push(r); else into.set(b.id, { ...b, rows: [r] }) } }
  const el = (b: Bucket) => { const o = g.options?.find(o => o.id === b.id), who = isPerson(g) && s.people[b.id]; return o ? <Chip o={o} /> : who ? <span className="who"><Avatar p={who} />{who.name}</span> : g.type === 'relation' ? <span className="who"><Icon page={s.pages[b.id]} size={15} />{b.name}</span> : <span className="clip">{g.type === 'checkbox' && b.id === 'no' ? 'Not ticked' : b.name}</span> }
  const list = [...into.values()].sort(byBucket).map(b => ({ id: b.id, el: el(b), rows: b.rows, props: Object.fromEntries((canRegroup(g) ? [[g.id, regrouped(g, undefined, b.id)]] : []).filter(x => x[1] !== undefined)), hue: g.options?.find(o => o.id === b.id)?.color })); if (view.turn && !g.options) list.reverse()
  const rest: Group[] = none.length || !list.length ? [{ id: '', el: <span className="muted">Not set</span>, rows: none, props: {} }] : []
  return g.options || g.type === 'person' ? [...rest, ...list] : [...list, ...rest]
}

/** Which groups are folded. Kept with the view, or for this visit only where the view cannot be changed. */
function useFold(space: Space, db: Page, view: View, save: VP['save']) {
  const [own, setOwn] = useState(view.shut ?? []), still = space.readOnly || !!db.locked, l = still ? own : view.shut ?? []
  return { shut: (id: string) => l.includes(id || '-'), fold: (id: string) => { const k = id || '-', n = l.includes(k) ? l.filter(x => x !== k) : [...l, k]; if (still) setOwn(n); else save({ shut: n.length ? n : undefined }) } }
}
function TableView({ space, db, view, rows, props, add, save, ctl }: VP) {
  const { shut: folded, fold } = useFold(space, db, view, save)
  const [most, setMost] = useState(30)
  useEffect(() => { const all = () => flushSync(() => setMost(Infinity)), back = () => setMost(30); addEventListener('beforeprint', all); addEventListener('afterprint', back); return () => { removeEventListener('beforeprint', all); removeEventListener('afterprint', back) } }, []) // paper shows everything
  const head = useRef<HTMLTableRowElement>(null), [pull, setPull] = useState<Record<string, number> | null>(null), widths = pull ?? view.widths ?? {}, sized = Object.keys(widths).length > 0
  const wide = (id: string) => widths[id] ? { className: 'sized', style: { '--w': widths[id] + 'px' } as React.CSSProperties } : { className: '', style: undefined }
  // The first change of a width fixes the others where they are, so only the one being dragged moves.
  const now = () => Object.fromEntries([...head.current!.querySelectorAll<HTMLElement>('th[data-col-id]')].map(t => [t.dataset.colId!, Math.round(t.getBoundingClientRect().width)]))
  const size = (id: string, name: string) => !space.readOnly && !db.locked && <Resizer from="right" label={`Width of ${name}`} min={70} max={() => 900} get={() => widths[id] ?? now()[id]} reset={() => { const w = { ...view.widths }; delete w[id]; save({ widths: Object.keys(w).length ? w : undefined }) }} set={(w, done) => { const all = { ...now(), ...widths, [id]: w }; if (done) { save({ widths: all }); setPull(null) } else setPull(all) }} />
  const total = (id: string, l: Page[]) => { const how = view.calcs?.[id], out = how && sumUp(space.snap, db.schema[id], l, how); return how ? <span className="calc"><span>{SUMS[how]}</span><b>{out || '–'}</b></span> : null }
  const calc = (id: string) => { const p = db.schema[id], how = view.calcs?.[id], out = how && sumUp(space.snap, p, rows, how); return space.readOnly || db.locked ? <span className="calc">{how && <><span>{SUMS[how]}</span><b>{out || '–'}</b></>}</span> : <Menu className={'calc' + (how ? '' : ' none')} title={`Calculate ${p?.name ?? 'Name'}`} width={200} label={how ? <><span>{SUMS[how]}</span><b>{out || '–'}</b></> : <span>Calculate</span>}>{close => <>{how && <button className="item" onClick={() => { const c = { ...view.calcs }; delete c[id]; save({ calcs: Object.keys(c).length ? c : undefined }); close() }}><X size={16} />None</button>}{sumsFor(space.snap, p, rows).map(k => <button key={k} className="item" aria-pressed={k === how} onClick={() => { save({ calcs: { ...view.calcs, [id]: k } }); close() }}>{SUMS[k]}{k === how && <Check size={16} className="end" />}</button>)}</>}</Menu> }
  const [colOver, setColOver] = useState(''), colKey = 'col' + db.id + view.id
  const dragCol = (e: React.PointerEvent, p: Prop) => { if (space.readOnly || db.locked || !e.currentTarget.contains(e.target as Node)) return; const near = (el: HTMLElement | null) => el?.dataset.drop === colKey && el.dataset.id !== p.id
    startDrag(e, (el, _y, x) => setColOver(near(el) ? el!.dataset.id + (x > 0.5 ? ' drop-after' : ' drop-before') : ''), (el, _y, x) => { if (near(el)) space.edit(() => arrange(propsOf(db), p.id, el.dataset.id!, x > 0.5).forEach((q, i) => { if (q.order !== i + 1) space.setSchema(db.id, { ...q, order: i + 1 }) })) }, p.name) }
  const off = space.readOnly, [shut, setShut] = useState<Record<string, boolean>>({}), g = db.schema[view.group ?? ''], every = useMemo(() => groupsOf(space, g, rows, false, view), [space, g, rows, view]), groups = every.slice(0, most), some = useSome(every.length > 3 ? 15 : undefined)
  const here = new Set(rows.map(r => r.id)), under = new Map<string, Page[]>()
  if (!view.flat) for (const r of rows) if (r.sub && here.has(r.sub) && r.sub !== r.id) under.set(r.sub, [...(under.get(r.sub) ?? []), r])
  const focusRow = (id: string) => setTimeout(() => document.querySelector<HTMLElement>(`tr[data-row="${id}"] .name :is(input,textarea)`)?.focus(), 30)
  const line = (r: Page, depth: number, path: string[], col?: string): React.ReactNode[] => { const subs = path.includes(r.id) ? [] : under.get(r.id) ?? [], open = !shut[r.id]
    return [<tr key={r.id} data-row={r.id} {...ctl?.at(r, col)} className={ctl?.look(r).trim() || undefined}><td {...wide('title')} className={'name ' + wide('title').className}>{ctl && !off && <Handle row={r} ctl={ctl} />}<div className="name-cell" style={{ paddingLeft: depth * 22 }} onClick={e => { if (!off && isPhone() && byTouch() && !(e.target as HTMLElement).closest('button,:focus')) openRow(space.id, r.id, view) }}>
      {under.size > 0 && <button className="twist" style={{ visibility: subs.length ? undefined : 'hidden' }} aria-label={`${open ? 'Hide' : 'Show'} sub-items of ${titleOf(r)}`} aria-expanded={open} onClick={() => setShut({ ...shut, [r.id]: open })}><ChevronRight size={15} /></button>}
      {off ? <RowTitle space={space} row={r} /> : <><TextField tall={view.wrap} className="cell" aria-label="Name" placeholder="Untitled" value={r.title} onSave={v => space.set(r.id, { title: v })} />{!view.flat && <button className="open sub" aria-label={`Add a sub-item to ${titleOf(r)}`} title="Add a sub-item" onClick={() => { setShut({ ...shut, [r.id]: false }); focusRow(add(g && canRegroup(g) && !g.reverse ? { [g.id]: r.props[g.id] } : {}, false, { sub: r.id })) }}><CornerDownRight size={14} /></button>}{depth > 0 && <button className="open sub bin" aria-label={`Move ${titleOf(r)} to trash`} title="Move to trash" onClick={() => trashPage(space, r.id)}><Trash2 size={14} /></button>}<button className="open" onClick={() => openRow(space.id, r.id, view)}>Open</button></>}</div></td>
      {props.map(p => <td key={p.id} {...wide(p.id)}><Cell space={space} db={db.id} row={r} prop={p} /></td>)}{!off && <td />}</tr>, ...(open ? subs.flatMap(x => line(x, depth + 1, [...path, r.id], col)) : [])] }
  const paste = (e: React.ClipboardEvent<HTMLElement>) => {
    const t = e.clipboardData.getData('text/plain'), td = (e.target as HTMLElement).closest('td'), tr = td?.closest<HTMLElement>('tr[data-row]'); if (off || !td || !tr || !e.currentTarget.contains(td) || !/[\t\n]/.test(t.replace(/\r?\n$/, ''))) return
    const cells = readCells(t), col = [...tr.children].indexOf(td); if (view.wrap && cells[0].length < 2 && (!col || props[col - 1]?.type === 'text')) return // several lines of one text
    e.preventDefault(); (e.target as HTMLElement).blur(); const seen = [...e.currentTarget.querySelectorAll<HTMLElement>('tr[data-row]')].map(x => rows.find(r => r.id === x.dataset.row)).filter((r, i, l): r is Page => !!r && l.indexOf(r) === i); pasteCells(space, db, view, [...seen, ...rows.filter(r => !seen.includes(r))], props, { row: tr.dataset.row!, col }, cells)
  }
  const tops = (l: Page[]) => view.flat ? l : l.filter(r => !r.sub || !here.has(r.sub) || r.sub === r.id || loops(r, space))
  return <Wrap.Provider value={!!view.wrap}><div className={'scroll' + (ctl && !off ? ' gutter' : '')} onKeyDown={arrows} onPaste={paste}><table className={'grid' + (sized ? ' fit' : '') + (view.wrap ? ' wrap' : '') + (view.lines ? ' lined' : '')}><thead><tr ref={head}><th data-col-id="title" {...wide('title')} className={'name ' + wide('title').className}>Name{size('title', 'Name')}</th>{props.map(p => <th key={p.id} data-col-id={p.id} data-drop={colKey} data-id={p.id} style={wide(p.id).style} className={(wide(p.id).className + (colOver.startsWith(p.id) ? ' ' + colOver.slice(p.id.length + 1) : '')).trim() || undefined} onPointerDown={e => dragCol(e, p)}><PropHead space={space} db={db} prop={p} extra={close => <ColumnMenu space={space} db={db} view={view} prop={p} save={save} close={close} />} />{size(p.id, p.name)}</th>)}{!off && <th className="plus"><AddProp space={space} db={db} icon /></th>}</tr></thead>
    {groups.map(k => { const { list, more } = some(k.id, tops(k.rows)); return <tbody key={k.id}>{g && <tr className="group"><td colSpan={props.length + 2}><button onClick={() => fold(k.id)} aria-expanded={!folded(k.id)} className="twist-row"><ChevronRight size={15} />{k.el}<span className="muted">{k.rows.length}</span></button></td></tr>}{(!g || !folded(k.id)) && <>{list.flatMap(r => line(r, 0, [], g ? k.id : undefined))}{more && <tr className="adder"><td colSpan={props.length + 2}>{more}</td></tr>}</>}
      {g && !off && !shut['g' + k.id] && <tr className="group"><td colSpan={props.length + 2}><AddRow run={() => focusRow(add(k.props, false))} /></td></tr>}{g && !folded(k.id) && Object.keys(view.calcs ?? {}).length > 0 && <tr className="sums"><td {...wide('title')} className={'name ' + wide('title').className}>{total('title', k.rows)}</td>{props.map(p => <td key={p.id} {...wide(p.id)}>{total(p.id, k.rows)}</td>)}{!off && <td />}</tr>}</tbody> })}
    {every.length > most && <tbody><tr className="adder"><td colSpan={props.length + 2}><More key={most} left={every.length - most} what="groups" run={() => setMost(most + 40)} /></td></tr></tbody>}
    {(!off || view.calcs) && <tfoot>{!g && !off && <tr className="adder"><td colSpan={props.length + 2}><AddRow run={() => focusRow(add({}, false))} /></td></tr>}<tr><td {...wide('title')} className={'name ' + wide('title').className}>{calc('title')}</td>{props.map(p => <td key={p.id} {...wide(p.id)}>{p.type !== 'button' && calc(p.id)}</td>)}{!off && <td />}</tr></tfoot>}</table>
    <p className="count">{rows.length} {rows.length === 1 ? 'row' : 'rows'}</p></div></Wrap.Provider>
}
/** What the head of a column can do to the view it is in. */
function ColumnMenu({ space, db, view, prop: p, save, close }: { space: Space; db: Page; view: View; prop: Prop; save: VP['save']; close: () => void }) {
  const sort = (desc?: boolean) => { save({ sort: undefined, sorts: [{ prop: p.id, ...(desc && { desc }) }, ...sortsOf(view).filter(s => s.prop !== p.id)] }); close() }
  const list = propsOf(db), i = list.findIndex(x => x.id === p.id), between = (after: boolean) => { const a = list[after ? i : i - 1]?.order, b = list[after ? i + 1 : i]?.order; return a === undefined ? b - 1 : b === undefined ? a + 1 : (a + b) / 2 }, fresh = (n: string) => { let name = n; for (let k = 2; list.some(x => x.name === name); k++) name = `${n} ${k}`; return name }
  const insert = (after: boolean) => { const id = newId(); space.setSchema(db.id, { id, name: fresh('Text'), type: 'text', order: between(after) }); close(); setTimeout(() => { document.querySelector<HTMLElement>(`th[data-id="${id}"] .prop-head`)?.click(); setTimeout(() => document.querySelector<HTMLInputElement>('.pop input')?.select(), 40) }, 60) }
  const copy = () => { const id = newId(); space.quiet++; space.edit(() => { space.setSchema(db.id, { ...p, id, name: fresh(`${p.name} copy`), order: between(true) }); if (!COMPUTED.includes(p.type)) for (const r of Object.values(space.snap.pages)) if (r.parent === db.id && r.props[p.id] !== undefined) space.setProp(r.id, id, r.props[p.id]) }); space.quiet--; close(); toast(`“${p.name}” duplicated.`, { label: 'Undo', run: () => space.dropSchema(db.id, id) }) }
  return <>{p.type !== 'button' && <><button className="item" onClick={() => sort()}><ArrowUpAZ size={16} />Sort ascending</button><button className="item" onClick={() => sort(true)}><ArrowDownAZ size={16} />Sort descending</button>
    <button className="item" onClick={() => { const k = kindOf(space.snap, p, []); save({ filters: [...(view.filters ?? []), { prop: p.id, op: FITS[k][0] }] }); close(); setTimeout(() => document.querySelector<HTMLElement>('.ops button[title=Filter]')?.click(), 60) }}><ListFilter size={16} />Filter by this</button></>}
    <button className="item" onClick={() => { save({ hidden: [...(view.hidden ?? []), p.id] }); close(); toast(`“${p.name}” is hidden in this view.`, { label: 'Undo', run: () => save({ hidden: view.hidden }) }) }}><EyeOff size={16} />Hide in this view</button>
    <button className="item" onClick={() => insert(false)}><ArrowLeftToLine size={16} />Insert before</button><button className="item" onClick={() => insert(true)}><ArrowRightToLine size={16} />Insert after</button>{!['relation', 'id', 'button'].includes(p.type) && <button className="item" onClick={copy}><Copy size={16} />Duplicate with its values</button>}<div className="sep" /></>
}
/** Two people can each make the other's row a sub-item while offline. Such rows are shown at the top rather than lost. */
function loops(r: Page, space: Space) { const seen = new Set<string>(); for (let x: Page | undefined = r; x?.sub; x = space.snap.pages[x.sub]) { if (seen.has(x.id)) return true; seen.add(x.id) } return false }

const CardBody = ({ space, row, props }: { space: Space; row: Page; props: Prop[] }) => { const l = props.filter(p => p.type !== 'button' && valueOf(space.snap, row, p) !== undefined); return <><b>{row.icon && <><Glyph icon={row.icon} /> </>}{titleOf(row)}</b>{!!l.length && <span className="card-props">{l.map(p => <Show key={p.id} space={space} prop={p} row={row} />)}</span>}</> }
const PICTURE = /\.(png|jpe?g|gif|webp|avif|svg|bmp)(\?.*)?$/i
/** What a card shows above its name. */
function CardTop({ space, db, view, row, always }: { space: Space; db: Page; view: View; row: Page; /** Leave room even when there is nothing to show, so names line up. */ always?: boolean }) {
  useTexts(); const kind = view.card ?? (view.type === 'gallery' ? 'cover' : 'none'); if (kind === 'none') return null
  const files: FileRef[] = db.schema[kind]?.type === 'files' ? row.props[kind] ?? [] : [], pic = kind === 'cover' ? row.cover : files.find(f => /^(https|hl-file):/.test(f.url) && (PICTURE.test(f.name) || PICTURE.test(f.url)))?.url, text = kind === 'text' ? pageState.get(row.id)?.text?.trim().slice(0, 420) : ''
  if (!pic && !text && !always) return null
  return <div className={'thumb' + (view.fit && pic ? ' whole' : '') + (text ? ' words' : '')}>{pic ? <CoverOf value={pic} small /> : text ? <p>{text}</p> : <Icon page={row} size={30} />}</div>
}

function Board({ space, db, view, rows, props, add, save, ctl }: VP) {
  const { shut, fold } = useFold(space, db, view, save)
  const g = db.schema[view.group ?? ''], [over, setOver] = useState<string | null>(null), some = useSome(), off = space.readOnly
  if (!g) return <p className="muted pad">Choose a property to group by, under View options.</p>
  const l = db.schema[view.lane ?? ''], lane = l && l.id !== g.id ? l : undefined, bid = db.id + view.id, at = ctl?.over && 'col' in ctl.over ? ctl.over : null, cols = groupsOf(space, g, rows, !view.full, view), shown = props.filter(p => p.id !== g.id && p.id !== lane?.id)
  const alone = (e: React.PointerEvent, r: Page) => { if (off || !canRegroup(g)) return; const from = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-col]')?.dataset.col; startDrag(e, el => setOver(el?.dataset.drop === bid ? el.dataset.col! : null), el => { if (el.dataset.drop === bid && el.dataset.col !== from) space.setProp(r.id, g.id, regrouped(g, valueOf(space.snap, r, g), el.dataset.col!, from)) }) }
  const look = (c: Group) => (view.bare || !c.hue ? '' : ` tinted h-${c.hue}`), hit = (c: Group, k?: Group) => at ? at.col === c.id && (!lane || at.lane === k?.id) : over === c.id
  const steady = off || !!db.locked, name = (c: Group) => { const o = !steady && g.options?.find(o => o.id === c.id); return o ? <Menu className="col-name" title={`Change ${o.name}`} width={230} label={c.el}>{close => <GroupEdit space={space} db={db} prop={g} id={o.id} close={close} />}</Menu> : c.el }
  const head = (c: Group) => <header>{name(c)}<span className="muted">{c.rows.length}</span><button className="ghost-btn" aria-label="Fold this group" title="Fold this group" onClick={() => fold(c.id)}><ChevronLeft size={15} /></button></header>
  const column = (c: Group, k?: Group) => { const inLane = k && new Set(k.rows), mine = inLane ? c.rows.filter(r => inLane.has(r)) : c.rows, { list, more } = some(c.id + (k ? '|' + k.id : ''), mine)
    if (shut(c.id)) return <section key={c.id} data-drop={bid} data-col={c.id} data-lane={k?.id} className={'folded' + look(c) + (hit(c, k) ? ' over' : '')}>{k ? <span className="muted">{mine.length || ''}</span> : <button aria-label="Unfold this group" title="Unfold this group" aria-expanded={false} onClick={() => fold(c.id)}><ChevronRight size={15} />{c.el}<span className="muted">{c.rows.length}</span></button>}</section>
    return <section key={c.id} data-drop={bid} data-col={c.id} data-lane={k?.id} className={(look(c) + (hit(c, k) ? ' over' : '')).trim()}>{!k && head(c)}
      {list.map(r => <button key={r.id} {...ctl?.at(r, c.id, k?.id)} className={'card' + (ctl?.look(r) ?? '')} onPointerDown={e => ctl ? ctl.grab(e, r) : alone(e, r)} onClick={e => open(e, space, r, view, ctl)}><CardTop space={space} db={db} view={view} row={r} /><CardBody space={space} row={r} props={shown} /></button>)}{more}
      {!off && <button className="add-row" onClick={() => add({ ...k?.props, ...c.props })}><Plus size={16} />New</button>}</section> }
  const size = view.size ? ' size-' + view.size : ''
  if (!lane) return <div className="scroll"><div className={'board' + size}>{cols.map(c => column(c))}{g.options && !steady && <Menu className="add-col" title="Add a group" width={230} label={<Plus size={17} />}>{close => <form onSubmit={e => { e.preventDefault(); const n = String(new FormData(e.currentTarget).get('n')).trim(); if (n && !g.options!.some(o => o.name.toLowerCase() === n.toLowerCase())) { const l = [...g.options!, { ...newOption(n, g.options!.length), ...(g.type === 'status' && { group: guessStage(n) }) }]; space.setSchema(db.id, { ...g, options: g.type === 'status' ? byStage(l) : l }) } close() }}><label className="field">New group<input name="n" autoFocus maxLength={80} /></label><button className="btn done">Add</button></form>}</Menu>}</div></div>
  return <div className="scroll"><div className={'lanes' + size}><div className="board heads">{cols.map(c => shut(c.id) ? column(c) : <section key={c.id} className={look(c).trim()}>{head(c)}</section>)}</div>
    {groupsOf(space, lane, rows, false, { ...view, turn: undefined }).map(k => <div key={k.id} className="lane"><button className="twist-row" aria-expanded={!shut('lane ' + k.id)} onClick={() => fold('lane ' + k.id)}><ChevronRight size={15} />{k.el}<span className="muted">{k.rows.length}</span></button>{!shut('lane ' + k.id) && <div className="board">{cols.map(c => column(c, k))}</div>}</div>)}</div></div>
}
/** The heading of a board's column: the option it stands for. */
function GroupEdit({ space, db: from, prop, id, close }: { space: Space; db: Page; prop: Prop; id: string; close: () => void }) {
  const db = useSnap(space).pages[from.id], p = db?.schema[prop.id], o = p?.options?.find(x => x.id === id); if (!p || !o) return null
  const l = p.options!, i = l.indexOf(o), save = (options: Option[]) => space.setSchema(db.id, { ...p, options: p.type === 'status' ? byStage(options) : options }), put = (x: Partial<Option>) => save(l.map(y => y.id === id ? { ...y, ...x } : y)), swap = (n: number) => { const m = [...l]; [m[i], m[n]] = [m[n], m[i]]; save(m) }, near = (n: number) => l[n] && (p.type !== 'status' || (l[n].group ?? 'doing') === (o.group ?? 'doing'))
  return <><label className="field">Name<TextField value={o.name} onSave={v => v.trim() && put({ name: v.trim() })} /></label><h4>Colour</h4><div className="hue-pick">{COLORS.map(c => <button key={c} className={'swatch c-' + c} aria-label={c} aria-pressed={c === o.color} onClick={() => put({ color: c })}>{c === o.color && <Check size={13} strokeWidth={3} />}</button>)}</div>
    {p.type === 'status' && <label className="field">Counts as<select value={o.group ?? 'doing'} onChange={e => put({ group: e.target.value as Stage })}>{Object.entries(STAGES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
    {near(i - 1) && <button className="item" onClick={() => swap(i - 1)}><ChevronLeft size={16} />Move left</button>}{near(i + 1) && <button className="item" onClick={() => swap(i + 1)}><ChevronRight size={16} />Move right</button>}
    <button className="item danger sep" onClick={() => { save(l.filter(x => x.id !== id)); close(); toast(`“${o.name}” deleted. Its items are under Not set.`, { label: 'Undo', run: () => space.setSchema(db.id, p) }) }}><Trash2 size={16} />Delete</button></>
}
/** Ctrl or Shift picks instead of opening. */
const open = (e: React.MouseEvent, space: Space, r: Page, view: View, ctl?: Rows) => ctl && !space.readOnly && (e.ctrlKey || e.metaKey || e.shiftKey) ? ctl.toggle(r.id, e.shiftKey) : openRow(space.id, r.id, view)
function ListView({ space, db, view, rows, props, add, save, ctl }: VP) { const some = useSome(), { shut, fold } = useFold(space, db, view, save); return <div className={'list' + (ctl && !space.readOnly ? ' gutter' : '')}>{groupsOf(space, db.schema[view.group ?? ''], rows, false, view).map(k => { const { list, more } = some(k.id, k.rows); return <div key={k.id}>{k.el && <h3 className="list-group"><button className="twist-row" aria-expanded={!shut(k.id)} onClick={() => fold(k.id)}><ChevronRight size={15} />{k.el}<span className="muted">{k.rows.length}</span></button></h3>}{(!k.el || !shut(k.id)) && <>{list.map(r => <div key={r.id} {...ctl?.at(r, k.el ? k.id : undefined)} className={'line-box' + (ctl?.look(r) ?? '')}>{ctl && !space.readOnly && <Handle row={r} ctl={ctl} />}<button className="line" onClick={e => open(e, space, r, view, ctl)}><Icon page={r} size={16} /><b>{titleOf(r)}</b>{props.map(p => <Show key={p.id} space={space} prop={p} row={r} />)}</button></div>)}{more}</>}</div> })}{!space.readOnly && <AddRow run={() => add()} />}</div> }
function Gallery({ space, db, view, rows, props, add, ctl }: VP) { const { list, more } = useSome()('', rows); return <><div className={'gallery' + (view.size ? ' size-' + view.size : '')}>{list.map(r => <button key={r.id} {...ctl?.at(r)} className={'card across' + (ctl?.look(r) ?? '')} onPointerDown={e => ctl?.grab(e, r, true)} onClick={e => open(e, space, r, view, ctl)}><CardTop space={space} db={db} view={view} row={r} always /><CardBody space={space} row={r} props={props} /></button>)}</div>{more}{!space.readOnly && <AddRow run={() => add()} />}</> }

function Calendar({ space, db, view, rows, add, save, ctl }: VP) {
  const [m, setM] = useState(() => new Date()), p = db.schema[view.date ?? ''], [over, setOver] = useState('')
  if (!p) return <p className="muted pad">Choose a Date property to place rows by, under View options.</p>
  const week = view.span === 'week', first = new Date(m.getFullYear(), m.getMonth(), (week ? m.getDate() : 1) - intoWeek(week ? m : new Date(m.getFullYear(), m.getMonth(), 1))), days = Array.from({ length: week ? 7 : 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)), shown = week || days[35].getMonth() === m.getMonth() ? days : days.slice(0, 35)
  const step = (n: number) => setM(week ? new Date(m.getFullYear(), m.getMonth(), m.getDate() + n * 7) : new Date(m.getFullYear(), m.getMonth() + n, 1)), what = week ? 'week' : 'month', name = week ? `${days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} to ${days[6].toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), blank = rows.filter(r => !r.props[p.id]).length, cid = db.id + view.id
  return <div className="cal-wrap"><div className="cal-head"><h3>{name}</h3><button aria-label={`Previous ${what}`} onClick={() => step(-1)}><ChevronLeft size={18} /></button><button onClick={() => setM(new Date())}>Today</button><button aria-label={`Next ${what}`} onClick={() => step(1)}><ChevronRight size={18} /></button>{!space.readOnly && !db.locked && <div className="seg" role="group" aria-label="How much to show">{([[undefined, 'Month'], ['week', 'Week']] as const).map(([k, n]) => <button key={n} aria-pressed={view.span === k} onClick={() => save({ span: k })}>{n}</button>)}</div>}{blank > 0 && <span className="muted">{blank} without a date</span>}</div>
    <div className="scroll"><div className={'cal' + (week ? ' week' : '')}>{shown.slice(0, 7).map(d => <b key={+d}>{d.toLocaleDateString(undefined, { weekday: 'short' })}</b>)}{shown.map(d => { const k = iso(d); return <div key={k} data-drop={cid} data-day={k} className={(!week && d.getMonth() !== m.getMonth() ? 'other ' : '') + (k === iso() ? 'today ' : '') + (over === k ? 'over' : '')}><span data-day={d.toLocaleDateString(undefined, { weekday: 'short' })}>{d.getDate()}</span>{!space.readOnly && <button className="cal-add" aria-label={`New on ${showDate(k)}`} onClick={() => add({ [p.id]: k })}><Plus size={15} /></button>}
      {rows.filter(r => isDay(r.props[p.id]) && dayOf(r.props[p.id]) <= k && (dayOf(r.props[p.id]) === k || dayOf(endOf(r.props[p.id])) >= k)).sort((a, b) => +(dayOf(b.props[p.id]) < k) - +(dayOf(a.props[p.id]) < k) || String(a.props[p.id]).slice(10, 16).localeCompare(String(b.props[p.id]).slice(10, 16))).map(r => <button key={r.id} data-row={r.id} onContextMenu={e => ctl?.menu(e, r)} className={'event' + (dayOf(r.props[p.id]) < k ? ' on' : '') + (dayOf(endOf(r.props[p.id])) > k ? ' more' : '') + (hueOf(space.snap, db, view, r) ? ' hue h-' + hueOf(space.snap, db, view, r) : '') + (ctl?.sel.has(r.id) ? ' sel' : '')} onPointerDown={e => !space.readOnly && startDrag(e, el => setOver(el?.dataset.drop === cid ? el.dataset.day! : ''), el => { if (el.dataset.drop === cid) space.setProp(r.id, p.id, onDay(addDays(dayOf(r.props[p.id]), daysBetween(k, el.dataset.day!)), r.props[p.id])) })} onClick={e => open(e, space, r, view, ctl)}>{r.props[p.id][10] === 'T' && dayOf(r.props[p.id]) === k && <time>{clock(new Date(startOf(r.props[p.id])))}</time>}{titleOf(r)}</button>)}</div> })}</div></div></div>
}
/** Shown on a row's own page: what it is part of, and what is part of it. */
export function SubItems({ space, row }: { space: Space; row: Page }) {
  const s = space.snap, list = Object.values(s.pages).filter(p => p.sub === row.id && p.parent === row.parent && p.kind === 'row' && !p.trashed).sort((a, b) => a.order - b.order), up = row.sub && s.pages[row.sub] && !inTrash(s, row.sub) ? s.pages[row.sub] : undefined, db = s.pages[row.parent ?? '']
  if (space.readOnly && !list.length && !up) return null
  return <section className="subs">{up && <div className="part-of"><span className="muted">Part of</span><RowTitle space={space} row={up} />{!space.readOnly && <button className="ghost-btn" aria-label="Take it out" title="Take it out" onClick={() => space.set(row.id, { sub: undefined })}><X size={15} /></button>}</div>}
    {!!list.length && <h4>Sub-items, {list.filter(r => isDone(db, r)).length} of {list.length} done</h4>}{list.map(r => <div key={r.id} className="part-of" onContextMenu={e => rightClick(e, 230, close => <RowMenu space={space} rows={[r]} close={close} />)}><RowTitle space={space} row={r} />{statusProp(db) && <Show space={space} prop={statusProp(db)!} row={r} />}{!space.readOnly && <span className="sub-acts"><button className="ghost-btn" aria-label={`Move ${titleOf(r)} to trash`} title="Move to trash" onClick={() => trashPage(space, r.id)}><Trash2 size={15} /></button><Menu className="ghost-btn" width={230} title={`More for ${titleOf(r)}`} label={<MoreHorizontal size={16} />}>{close => <RowMenu space={space} rows={[r]} close={close} />}</Menu></span>}</div>)}
    {!space.readOnly && <button className="add-row" onClick={() => space.add({ parent: row.parent, kind: 'row', sub: row.id, title: 'New sub-item' })}><Plus size={16} />Add a sub-item</button>}</section>
}
