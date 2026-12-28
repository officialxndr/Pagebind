// Everything that can be set for one view, and for the database behind it. One panel, with a page for each part.
import { useMemo, useState } from 'react'
import { ArrowDownUp, ArrowLeft, ArrowUpRight, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, Database as DbIcon, Download, Ellipsis, Eye, EyeOff, Flag, GripVertical, Group as GroupIcon, Link2, ListChecks, ListFilter, ListTree, Lock, PanelLeft, Plus, Repeat2, Rss, Settings2, SlidersHorizontal, Trash2, Waypoints, Workflow, X, Zap, Paintbrush, PencilLine, Heading } from 'lucide-react'
import { COLORS, inTrash, statusOptions, useSnap, spaces, type Page, type Prop, type Space, type View, type ViewType } from './space'
import { newId } from './config'
import { byOrder, canGroup, kindOf, propsOf, SPANS, sortsOf, statusProp, type Span } from './values'
import { AddProp, databases, PropHead, relate, TYPES } from './cells'
import { ChartOptions } from './Charts'
import { arrange, Filters, firstView, Sorts, startSprints, VIEWS } from './Database'
import { EmojiPicker } from './emoji'
import { takeOut } from './exchange'
import { templatesOf } from './actions'
import { go, Icon, linkTo, Menu, startDrag, TextField, titleOf, toast } from './ui'

export type Part = '' | 'layout' | 'props' | 'filter' | 'sort' | 'group' | 'colour' | 'source' | 'edit' | 'turn' | 'more' | 'calendar' | 'databases'
const TITLES: Record<Part, string> = { '': 'View settings', layout: 'Layout', props: 'Property visibility', filter: 'Filter', sort: 'Sort', group: 'Group', colour: 'Conditional colour', source: 'Source', edit: 'Edit properties', turn: 'Turn into', more: 'More settings', calendar: 'Show in calendar', databases: 'Manage databases' }
/** Where a view can be switched to look at another database: only where it stands on a page. */
export type Switch = (to: string) => void
interface Given { space: Space; db: string; view: string; close: () => void; show: (id: string) => void; autos: () => void; feed: (v: View) => void; source?: Switch }

export const ViewIcon = ({ view, size = 16 }: { view: View; size?: number }) => { const I = VIEWS[view.type][1]; return view.icon ? <Icon page={{ icon: view.icon } as Page} size={size} /> : <I size={size} /> }
/** The icon and name of a view. */
function NameLine({ view, save, focus }: { view: View; save: (p: Partial<View>) => void; focus?: boolean }) {
  return <div className="view-name"><Menu className="view-icon" title={view.icon ? 'Change icon' : 'Add an icon'} width={328} label={<ViewIcon view={view} size={18} />}>{close => <><EmojiPicker pictures pick={e => { save({ icon: e }); close() }} />{view.icon && <button className="item" onClick={() => { save({ icon: undefined }); close() }}><Trash2 size={16} />Remove icon</button>}</>}</Menu>
    <TextField aria-label="View name" value={view.name} autoFocus={focus} onFocus={e => e.target.select()} onSave={v => v.trim() && save({ name: v.trim() })} /></div>
}
const Tick = ({ label, on, put }: { label: string; on: boolean; put: (on: boolean) => void }) => <label className="item"><input type="checkbox" className="check" checked={on} onChange={e => put(e.target.checked)} />{label}</label>
function Row({ icon, label, value, run, more = true, danger }: { icon: React.ReactNode; label: string; value?: React.ReactNode; run: () => void; more?: boolean; danger?: boolean }) { return <button className={'item' + (danger ? ' danger' : '')} onClick={run}>{icon}{label}{(value !== undefined || more) && <span className="end muted vs-value">{value}{more && <ChevronRight size={15} />}</span>}</button> }

const starKey = (db: string, v: View, page: string) => `${db}//v-${v.id}${v.own ? '@' + page : ''}`
const herePage = (db: string) => location.hash.split('/')[2] || db

export function ViewPanel({ start = '', ...g }: Given & { start?: Part }) {
  const { space, db: id, view: vid, close, show } = g, db = useSnap(space).pages[id], view = db?.views[vid], [part, setPart] = useState<Part>(start); if (!view) return null
  const save = (p: Partial<View>) => space.setView(id, { ...space.snap.pages[id].views[vid], ...p }), props = propsOf(db), t = view.type, plain = !['form', 'dashboard'].includes(t), hidden = view.hidden ?? [], live = (view.filters ?? []).length, sorts = sortsOf(view).length, grouped = db.schema[view.group ?? '']
  const head = <div className="vs-head">{part ? <button className="ghost-btn" aria-label="Back" onClick={() => setPart('')}><ArrowLeft size={17} /></button> : null}<b>{TITLES[part]}</b><button className="ghost-btn" aria-label="Close" onClick={close}><X size={17} /></button></div>, at = { space, db, view, save }
  if (part) return <div className="vs">{head}{part === 'layout' ? <Layout {...at} /> : part === 'props' ? <Visible {...at} /> : part === 'filter' ? <Filters space={space} db={db} filters={view.filters ?? []} save={filters => save({ filters })} any={view.any} setAny={any => save({ any: any || undefined })} /> : part === 'sort' ? <Sorts props={props} list={sortsOf(view)} save={l => save({ sort: undefined, sorts: l.length ? l : undefined })} />
    : part === 'group' ? <Groups {...at} /> : part === 'colour' ? <Hues {...at} /> : part === 'source' ? <Source {...at} change={g.source} close={close} /> : part === 'edit' ? <div className="vs-props">{props.map(p => <PropHead key={p.id} space={space} db={db} prop={p} />)}<AddProp space={space} db={db} /></div>
    : part === 'turn' ? <Turn {...at} close={close} /> : part === 'more' ? <More {...at} close={close} embedded={!!g.source} /> : part === 'calendar' ? <CalendarChoice space={space} db={db} close={close} feed={t === 'calendar' ? () => { close(); g.feed(view) } : undefined} /> : <Databases {...at} close={close} change={g.source} />}</div>
  return <div className="vs">{head}<NameLine view={view} save={save} />
    <Row icon={<ViewIcon view={{ ...view, icon: undefined }} />} label="Layout" value={VIEWS[t][0]} run={() => setPart('layout')} />
    {plain && t !== 'chart' && <Row icon={<Eye size={16} />} label="Property visibility" value={props.length - hidden.filter(h => db.schema[h]).length} run={() => setPart('props')} />}
    {plain && <Row icon={<ListFilter size={16} />} label="Filter" value={live || undefined} run={() => setPart('filter')} />}
    {plain && !['chart', 'map', 'calendar'].includes(t) && <Row icon={<ArrowDownUp size={16} />} label="Sort" value={sorts || undefined} run={() => setPart('sort')} />}
    {['table', 'list', 'board'].includes(t) && <Row icon={<GroupIcon size={16} />} label="Group" value={grouped?.name} run={() => setPart('group')} />}
    {plain && t !== 'chart' && <Row icon={<Paintbrush size={16} />} label="Conditional colour" value={view.hues?.length} run={() => setPart('colour')} />}
    <Row icon={<Link2 size={16} />} label="Copy link to view" more={false} run={() => { close(); copyLink(space, id, view) }} />
    <h4 className="sep">Database settings</h4>
    <Row icon={<Waypoints size={16} />} label="Source" value={titleOf(db)} run={() => setPart('source')} />
    <Row icon={<SlidersHorizontal size={16} />} label="Edit properties" value={props.length} run={() => setPart('edit')} />
    <Row icon={<Zap size={16} />} label="Automations" value={db.autos?.length} run={g.autos} />
    <Row icon={<Repeat2 size={16} />} label="Turn into" run={() => setPart('turn')} />
    <Row icon={<Ellipsis size={16} />} label="More settings" run={() => setPart('more')} />
    <div className="sep" /><Row icon={<DbIcon size={16} />} label="Manage databases" run={() => setPart('databases')} />
    <Row icon={<Lock size={16} />} label="Lock database" more={false} run={() => { close(); lock(space, db) }} />
    <Row icon={<CalendarDays size={16} />} label="Show in calendar" value={db.cal ? 'On' : 'Off'} run={() => setPart('calendar')} />
    {Object.values(db.views).filter(v => (v.own ?? '') === (view.own ?? '')).length > 1 && <Row icon={<Trash2 size={16} />} label="Delete view" danger more={false} run={() => { close(); dropView(space, db, view); show('') }} />}</div>
}
const copyLink = (space: Space, id: string, view: View) => void navigator.clipboard?.writeText(linkTo(space.id, view.own ? herePage(id) : id, 'v-' + view.id)).then(() => toast('Link copied. It opens on this view.'))
const lock = (space: Space, db: Page) => { space.set(db.id, { locked: true }); toast('Views and properties are locked. Items can still change.', { label: 'Undo', run: () => space.set(db.id, { locked: undefined }) }) }
const dropView = (space: Space, db: Page, view: View) => { space.dropView(db.id, view.id); toast(`“${view.name}” deleted.`, { label: 'Undo', run: () => space.setView(db.id, view) }) }
function turnTo(space: Space, db: Page, view: View, t: ViewType) { if (t === view.type) return; const v = firstView(space, db, t, byOrder(db.views)), kept = Object.fromEntries(Object.entries(view).filter(([, x]) => x !== undefined)); space.setView(db.id, { ...v, ...kept, type: t, name: view.name === VIEWS[view.type][0] ? VIEWS[t][0] : view.name } as View) }

/** What clicking a view that is already open offers. */
export function ViewMenu(g: Given) {
  const { space, db: id, view: vid, close, show } = g, snap = useSnap(space), db = snap.pages[id], view = db?.views[vid], [part, setPart] = useState<'' | 'name' | 'layout' | 'source' | 'all'>(''); if (!view) return null
  const views = byOrder(db.views).filter(v => (v.own ?? '') === (view.own ?? '')), i = views.indexOf(view), save = (p: Partial<View>) => space.setView(id, { ...space.snap.pages[id].views[vid], ...p }), order = (l: View[]) => space.edit(() => l.forEach((w, n) => { if (w.order !== n + 1) space.setView(id, { ...w, order: n + 1 }) })), star = starKey(id, view, herePage(id)), starred = snap.stars.includes(star), back = <button className="item" onClick={() => setPart('')}><ChevronLeft size={16} />Back</button>
  if (part === 'all') return <ViewPanel {...g} />
  if (part === 'name') return <><NameLine view={view} save={save} focus /></>
  if (part === 'layout') return <>{back}<h4>Display as</h4>{(Object.keys(VIEWS) as ViewType[]).map(t => { const [n, J] = VIEWS[t]; return <button key={t} className="item" aria-pressed={t === view.type} onClick={() => { turnTo(space, db, view, t); show(vid); close() }}><J size={16} />{n}{t === view.type && <Check size={16} className="end" />}</button> })}</>
  if (part === 'source') return <>{back}<Source space={space} db={db} change={g.source} close={close} /></>
  return <><Row icon={<PencilLine size={16} />} label="Rename" more={false} run={() => setPart('name')} />
    <Row icon={<Paintbrush size={16} />} label="Display as" value={VIEWS[view.type][0]} run={() => setPart('layout')} />
    <Row icon={<Settings2 size={16} />} label="Edit view" more={false} run={() => { show(vid); setPart('all') }} />
    <Row icon={<Waypoints size={16} />} label="Source" value={titleOf(db)} run={() => setPart('source')} />
    <div className="sep" /><Row icon={<Link2 size={16} />} label="Copy link to view" more={false} run={() => { close(); copyLink(space, id, view) }} />
    <Row icon={<PanelLeft size={16} />} label={starred ? 'Take out of the sidebar' : 'Add view to sidebar'} more={false} run={() => { space.star(star); close(); if (!starred) toast(`“${view.name}” is in your sidebar, under Favourites.`) }} />
    {g.source && <Row icon={<ArrowUpRight size={16} />} label="Open as full page" more={false} run={() => { close(); go(space.id, view.own ? id : `${id}//v-${vid}`) }} />}
    {g.source && <Row icon={view.untitled ? <Eye size={16} /> : <EyeOff size={16} />} label={view.untitled ? 'Show the database title' : 'Hide the database title'} more={false} run={() => { save({ untitled: !view.untitled || undefined }); close() }} />}
    <div className="sep" /><Row icon={<Copy size={16} />} label="Duplicate view" more={false} run={() => { const n = newId(), l = [...views]; l.splice(i + 1, 0, { ...view, id: n, name: `${view.name} copy`, order: 0 }); order(l); show(n); close() }} />
    {i > 0 && <Row icon={<ChevronLeft size={16} />} label="Move left" more={false} run={() => order(arrange(views, vid, views[i - 1].id, false))} />}{i < views.length - 1 && <Row icon={<ChevronRight size={16} />} label="Move right" more={false} run={() => order(arrange(views, vid, views[i + 1].id, true))} />}
    {views.length > 1 && <Row icon={<Trash2 size={16} />} label="Delete view" danger more={false} run={() => { close(); dropView(space, db, view) }} />}
    <div className="sep" /><Row icon={<CalendarDays size={16} />} label={db.cal ? 'Manage in calendar' : 'Show in calendar'} more={false} run={() => { if (db.cal) { close(); go(space.id, 'calendar') } else if (showInCalendar(space, db)) close(); else { show(vid); setPart('all') } }} /></>
}
/** Puts a database on the calendar by its likeliest date. */
export function showInCalendar(space: Space, db: Page) {
  const l = propsOf(db).filter(p => p.type === 'date'), p = l.find(p => /due|deadline|when|date|start/i.test(p.name)) ?? l[0]; if (!p) { toast(`${titleOf(db)} has no Date property yet. Add one, and it can go on the calendar.`); return false }
  const used = [...new Set([space, ...spaces.values()])].flatMap(databases).map(d => d.cal?.color); space.set(db.id, { cal: { prop: p.id, color: COLORS.slice(1).find(c => !used.includes(c)) ?? 'blue', show: propsOf(db).filter(p => p.type === 'status').slice(0, 1).map(p => p.id) } }); toast(`${titleOf(db)} is on your calendar, by ${p.name}.`, { label: 'Open calendar', run: () => go(space.id, 'calendar') }); return true
}

type At = { space: Space; db: Page; view: View; save: (p: Partial<View>) => void }
function Layout({ space, db, view, save }: At) {
  const props = propsOf(db), t = view.type, pick = (label: string, key: 'date' | 'end' | 'dep' | 'place', ok: (p: Prop) => boolean, none = 'Choose…') => <label className="field">{label}<select value={view[key] ?? ''} onChange={e => save({ [key]: e.target.value || undefined })}><option value="">{none}</option>{props.filter(ok).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  const cards = t === 'board' || t === 'gallery', g = db.schema[view.group ?? ''], dates = (p: Prop) => p.type === 'date', deps = (p: Prop) => p.type === 'relation' && p.to === db.id && !p.reverse, top = view.card ?? (t === 'gallery' ? 'cover' : 'none')
  return <><div className="vs-types">{(Object.keys(VIEWS) as ViewType[]).map(k => { const [n, I] = VIEWS[k]; return <button key={k} aria-pressed={k === t} onClick={() => turnTo(space, db, view, k)}><I size={19} />{n}</button> })}</div>
    {t === 'calendar' && pick('Show by date', 'date', dates)}{t === 'map' && pick('Place', 'place', p => p.type === 'place')}{t === 'chart' && <ChartOptions db={db} spec={view.chart ?? { kind: 'bar' }} save={chart => save({ chart })} />}
    {t === 'timeline' && <>{pick('Starts on', 'date', dates)}{pick('Ends on', 'end', dates, 'The same property')}{props.some(deps) ? <>{pick('Waits for', 'dep', deps, 'Not shown')}{view.dep && <Tick label="Move waiting items along too" on={view.push !== false} put={push => save({ push })} />}</> : <button className="item" onClick={() => dependencies(space, db, save)}><Plus size={16} />Turn on dependencies</button>}</>}
    {cards && <><label className="field">On each card<select value={top} onChange={e => save({ card: e.target.value })}><option value="none">No picture</option><option value="cover">Cover</option><option value="text">Start of the text</option>{props.filter(p => p.type === 'files').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="field">Card size<select value={view.size ?? ''} onChange={e => save({ size: (e.target.value || undefined) as View['size'] })}><option value="s">Small</option><option value="">Medium</option><option value="l">Large</option></select></label>{!['none', 'text'].includes(top) && <Tick label="Show the whole picture" on={!!view.fit} put={on => save({ fit: on || undefined })} />}</>}
    {t === 'board' && g?.options && <Tick label="Coloured columns" on={!view.bare} put={on => save({ bare: !on || undefined })} />}
    {t === 'table' && <><Tick label="Wrap long text" on={!!view.wrap} put={on => save({ wrap: on || undefined })} /><Tick label="Lines between columns" on={!!view.lines} put={on => save({ lines: on || undefined })} /><Tick label="Nest sub-items" on={!view.flat} put={on => save({ flat: !on || undefined })} /></>}
    {!['form', 'dashboard', 'chart'].includes(t) && <label className="field">Open items<select value={view.open ?? 'side'} onChange={e => save({ open: e.target.value === 'side' ? undefined : e.target.value as View['open'] })}><option value="side">Beside this page</option><option value="centre">In the middle</option><option value="page">As a full page</option></select></label>}</>
}
function dependencies(space: Space, db: Page, save?: (p: Partial<View>) => void) { const id = newId(); space.edit(() => { space.setSchema(db.id, { id, name: 'Waits for', type: 'relation', order: Math.max(0, ...propsOf(db).map(p => p.order)) + 1 }) }); relate(space, space.snap.pages[db.id], space.snap.pages[db.id].schema[id], db.id, 'Holds up'); save?.({ dep: id, push: true }) }

/** Which properties this view shows, and in what order. */
function Visible({ space, db, view, save }: At) {
  const [q, setQ] = useState(''), [over, setOver] = useState(''), props = propsOf(db), hidden = view.hidden ?? [], find = q.trim().toLowerCase(), l = props.filter(p => p.name.toLowerCase().includes(find)), key = 'vis' + db.id
  const line = (p: Prop) => { const I = TYPES[p.type][1], off = hidden.includes(p.id); return <div key={p.id} className={'vs-prop' + (over.startsWith(p.id) ? ' ' + over.slice(p.id.length + 1) : '')} data-drop={key} data-id={p.id}>
    <button className="row-grip" aria-label={`Move ${p.name}`} title="Drag to change the order" onPointerDown={e => { const near = (el: HTMLElement | null) => el?.dataset.drop === key && el.dataset.id !== p.id; startDrag(e, (el, y) => setOver(near(el) ? `${el!.dataset.id} ${y > 0.5 ? 'drop-after' : 'drop-before'}` : ''), (el, y) => { if (near(el)) space.edit(() => arrange(props, p.id, el.dataset.id!, y > 0.5).forEach((x, i) => { if (x.order !== i + 1) space.setSchema(db.id, { ...x, order: i + 1 }) })) }, p.name) }}><GripVertical size={15} /></button><I size={16} /><span className="clip">{p.name}</span>
    <button className="ghost-btn" aria-label={`${off ? 'Show' : 'Hide'} ${p.name}`} aria-pressed={!off} onClick={() => save({ hidden: off ? hidden.filter(h => h !== p.id) : [...hidden, p.id] })}>{off ? <EyeOff size={16} /> : <Eye size={16} />}</button></div> }
  const on = l.filter(p => !hidden.includes(p.id)), off = l.filter(p => hidden.includes(p.id)), where = VIEWS[view.type][0].toLowerCase()
  return <><input className="pop-q" aria-label="Search for a property" placeholder="Search for a property…" value={q} onChange={e => setQ(e.target.value)} />
    <div className="vs-split"><h4>Shown in {where}</h4>{on.length > 0 && <button className="link" onClick={() => save({ hidden: props.map(p => p.id) })}>Hide all</button>}</div>
    {!find && <div className="vs-prop"><span className="row-grip" /><Heading size={16} /><span>Name</span><span className="ghost-btn still" title="The name always shows"><Eye size={16} /></span></div>}{on.map(line)}
    {off.length > 0 && <div className="vs-split"><h4>Hidden in {where}</h4><button className="link" onClick={() => save({ hidden: undefined })}>Show all</button></div>}{off.map(line)}{find && !l.length && <p className="muted pad">No property by that name.</p>}</>
}
function Groups({ space, db, view, save }: At) {
  const t = view.type, props = propsOf(db).filter(canGroup), g = db.schema[view.group ?? ''], kind = useMemo(() => g && kindOf(space.snap, g, Object.values(space.snap.pages).filter(r => r.parent === db.id && r.kind === 'row').slice(0, 40)), [space.snap, g, db.id])
  return <><label className="field">Group by<select value={g?.id ?? ''} onChange={e => save({ group: e.target.value || undefined })}><option value="">{t === 'board' ? 'Choose…' : 'No groups'}</option>{props.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {g && <>{kind === 'date' && <label className="field">Dates by<select value={view.by ?? 'near'} onChange={e => save({ by: e.target.value === 'near' ? undefined : e.target.value as Span })}>{Object.entries(SPANS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
      {kind === 'number' && g.type !== 'id' && <label className="field">Numbers in steps of<TextField inputMode="decimal" placeholder="Each number by itself" value={view.step ? String(view.step) : ''} onSave={v => { const n = Number(v); save({ step: n > 0 ? n : undefined }) }} /></label>}
      {!g.options && g.type !== 'checkbox' && <Tick label={kind === 'date' ? 'Latest first' : kind === 'number' ? 'Largest first' : 'Last ones first'} on={!!view.turn} put={on => save({ turn: on || undefined })} />}</>}
    {t === 'board' && <><Tick label="Hide empty groups" on={!!view.full} put={on => save({ full: on || undefined })} /><label className="field">Split into rows by<select value={view.lane ?? ''} onChange={e => save({ lane: e.target.value || undefined })}><option value="">No rows</option>{props.filter(p => p.id !== view.group).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></>}</>
}
/** Rules that colour rows. */
function Hues({ space, db, view, save }: At) {
  const list = view.hues ?? [], [open, setOpen] = useState(''), put = (id: string, p: Partial<(typeof list)[number]>) => save({ hues: list.map(h => h.id === id ? { ...h, ...p } : h) })
  return <>{!list.length && <p className="muted pad">Give items a colour when they fit a rule, such as red when they are late.</p>}{list.map((h, i) => <div key={h.id} className="hue-rule"><div className="pick"><button className={'swatch c-' + h.color} aria-label={`Change colour of rule ${i + 1}`} onClick={() => put(h.id, { color: COLORS[(COLORS.indexOf(h.color) + 1) % COLORS.length] })} /><button className="item" aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? '' : h.id)}>{h.filters.map(f => f.prop === 'title' ? 'Name' : db.schema[f.prop]?.name).filter(Boolean).join(', ') || 'Choose when'}<ChevronRight size={15} className="end" style={{ rotate: open === h.id ? '90deg' : undefined }} /></button><button className="ghost-btn" aria-label={`Delete rule ${i + 1}`} onClick={() => save({ hues: list.length > 1 ? list.filter(x => x.id !== h.id) : undefined })}><X size={15} /></button></div>
    {open === h.id && <Filters space={space} db={db} filters={h.filters} save={filters => put(h.id, { filters })} />}</div>)}
    <button className="item" onClick={() => { const id = newId(), st = statusProp(db); save({ hues: [...list, { id, color: COLORS[(list.length + 2) % COLORS.length], filters: [{ prop: st?.id ?? 'title', op: st ? 'is' : 'has' }] }] }); setOpen(id) }}><Plus size={16} />Add a colour rule</button></>
}
function Source({ space, db, change, close }: { space: Space; db: Page; change?: Switch; close: () => void }) {
  const [q, setQ] = useState(''), l = databases(space).filter(d => titleOf(d).toLowerCase().includes(q.trim().toLowerCase()))
  if (!change) return <><button className="item" aria-pressed="true"><Icon page={db} size={16} />{titleOf(db)}<Check size={16} className="end" /></button><p className="muted pad">These are the views of the database itself. To look at it from another page, or at another database from here, type / on a page and choose “Show” and its name.</p></>
  return <><input className="pop-q" aria-label="Find a database" placeholder="Show the items of…" value={q} onChange={e => setQ(e.target.value)} />{l.map(d => <button key={d.id} className="item" aria-pressed={d.id === db.id} onClick={() => { close(); if (d.id !== db.id) change(d.id) }}><Icon page={d} size={16} /><span className="clip">{titleOf(d)}</span>{d.id === db.id && <Check size={16} className="end" />}</button>)}{!l.length && <p className="muted pad">No database by that name.</p>}</>
}
function Turn({ space, db, save, close }: At & { close: () => void }) {
  const props = propsOf(db), last = () => Math.max(0, ...propsOf(space.snap.pages[db.id]).map(p => p.order)) + 1, need = [!props.some(p => p.type === 'status') && 'Status', !props.some(p => p.type === 'person') && 'Who', !props.some(p => p.type === 'date') && 'Due'].filter(Boolean) as string[], deps = props.some(p => p.type === 'relation' && p.to === db.id && !p.reverse)
  const tasks = () => { const made: string[] = []; space.edit(() => { let n = last(); for (const k of need) { const id = newId(); made.push(id); space.setSchema(db.id, { id, name: props.some(p => p.name === k) ? k + ' 2' : k, order: n++, ...(k === 'Status' ? { type: 'status' as const, options: statusOptions() } : { type: k === 'Who' ? 'person' as const : 'date' as const }) }) } }); toast(`${need.join(', ')} added. Items given to you now show on Home.`, { label: 'Undo', run: () => space.edit(() => made.forEach(i => space.dropSchema(db.id, i))) }) }
  const Big = ({ icon, name, about, on, run }: { icon: React.ReactNode; name: string; about: string; on: boolean; run: () => void }) => <button className="item tall vs-big" disabled={on} onClick={run}>{icon}<span><b>{name}</b><small>{about}</small></span>{on && <Check size={16} className="end" />}</button>
  return <><Big icon={<ListChecks size={18} />} name="A task list" about="A status, a person and a due date for each item." on={!need.length} run={tasks} /><Big icon={<Flag size={18} />} name="Tasks in sprints" about="Work in stretches of two weeks, with what is left carried over." on={!!db.sprint} run={() => { close(); startSprints(space, db) }} />
    <Big icon={<Workflow size={18} />} name="Items that wait for others" about="Moving one on the timeline moves what waits for it." on={deps} run={() => { dependencies(space, db, save); toast('Dependencies are on. The timeline draws them.') }} /></>
}
function More({ space, db, view, save, close, embedded }: At & { close: () => void; embedded: boolean }) {
  const temps = templatesOf(space, db.id)
  return <><label className="field">Description<TextField value={db.about ?? ''} placeholder="What this is for" onSave={v => space.set(db.id, { about: v.trim() || undefined })} /></label>
    <label className="field">Every new item starts from<select value={temps.some(t => t.id === db.start) ? db.start : ''} onChange={e => space.set(db.id, { start: e.target.value || undefined })}><option value="">Nothing</option>{temps.map(t => <option key={t.id} value={t.id}>{titleOf(t)}</option>)}</select></label>
    {embedded && <Tick label="Show the database title" on={!view.untitled} put={on => save({ untitled: !on || undefined })} />}
    <Row icon={<Download size={16} />} label="Export as CSV" more={false} run={() => { close(); takeOut(space, db.id).catch(e => toast(e.message)) }} />{embedded && <Row icon={<ArrowUpRight size={16} />} label="Open the database" more={false} run={() => { close(); go(space.id, db.id) }} />}</>
}
/** Every database of the space, and what can be done with it from here. */
function Databases({ space, db, close, change }: At & { close: () => void; change?: Switch }) {
  const [q, setQ] = useState(''), s = space.snap, l = databases(space).filter(d => titleOf(d).toLowerCase().includes(q.trim().toLowerCase())), many = (d: Page) => Object.values(s.pages).filter(r => r.parent === d.id && r.kind === 'row' && !r.trashed).length
  return <><input className="pop-q" aria-label="Find a database" placeholder="Find a database" value={q} onChange={e => setQ(e.target.value)} />{l.map(d => <div key={d.id} className="pick"><button className="item tall" aria-pressed={d.id === db.id} onClick={() => { close(); go(space.id, d.id) }}><Icon page={d} size={16} /><span className="vs-two"><b className="clip">{titleOf(d)}</b><small>{many(d)} {many(d) === 1 ? 'item' : 'items'}{d.parent && s.pages[d.parent] && !inTrash(s, d.parent) ? `, in ${titleOf(s.pages[d.parent])}` : ''}</small></span></button>
    <button className="ghost-btn" aria-label={d.cal ? `Take ${titleOf(d)} off the calendar` : `Show ${titleOf(d)} in the calendar`} title={d.cal ? 'On the calendar' : 'Show in the calendar'} aria-pressed={!!d.cal} onClick={() => d.cal ? space.set(d.id, { cal: undefined }) : showInCalendar(space, d)}>{d.cal ? <CalendarDays size={16} className="on" /> : <CalendarPlus size={16} />}</button>{change && d.id !== db.id && <button className="ghost-btn" aria-label={`Show ${titleOf(d)} here`} title="Show here instead" onClick={() => { close(); change(d.id) }}><ListTree size={16} /></button>}</div>)}</>
}
/** Which properties the events of a database show, and what colours them. */
export function CalendarDetails({ space, db: from }: { space: Space; db: Page }) {
  const db = useSnap(space).pages[from.id], cal = db?.cal; if (!cal) return null
  const l = propsOf(db), hues = l.filter(p => p.options), on = cal.show ?? [], put = (p: Partial<typeof cal>) => space.set(db.id, { cal: { ...cal, ...p } })
  return <>{hues.length > 0 && <label className="field">Colour events by<select value={db.schema[cal.by ?? ''] ? cal.by : ''} onChange={e => put({ by: e.target.value || undefined })}><option value="">The database’s colour</option>{hues.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <h4>Show on each event</h4>{l.filter(p => p.id !== cal.prop && p.type !== 'button').map(p => <Tick key={p.id} label={p.name} on={on.includes(p.id)} put={x => put({ show: x ? [...on, p.id] : on.filter(i => i !== p.id) })} />)}<p className="muted pad small">Empty ones are left out. A crowded day in the month shows only names.</p></>
}
/** Whether a database is on the calendar, by which date, and in what colour. Used here and on the calendar itself. */
export function CalendarChoice({ space, db: from, close, feed, plain }: { space: Space; db: Page; close: () => void; feed?: () => void; plain?: boolean }) {
  const db = useSnap(space).pages[from.id], dates = propsOf(db).filter(p => p.type === 'date'), cal = db.cal
  return <>{!dates.length ? <><p className="muted pad">Items go on the calendar by a date, and this database has no Date property yet.</p><button className="item" onClick={() => { const id = newId(); space.edit(() => { space.setSchema(db.id, { id, name: 'Date', type: 'date', time: true, range: true, order: Math.max(0, ...propsOf(db).map(p => p.order)) + 1 }); space.set(db.id, { cal: { prop: id, color: 'blue' } }) }) }}><CalendarPlus size={16} />Add a Date property and show it</button></>
    : <><Tick label={`Show ${titleOf(db)} in the calendar`} on={!!cal} put={on => on ? showInCalendar(space, db) : space.set(db.id, { cal: undefined })} />
      {cal && <><label className="field">By which date<select value={cal.prop} onChange={e => space.set(db.id, { cal: { ...cal, prop: e.target.value } })}>{!db.schema[cal.prop] && <option value={cal.prop}>Choose…</option>}{dates.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><h4>Colour</h4><div className="hue-pick">{COLORS.map(c => <button key={c} className={'swatch c-' + c} aria-label={c} aria-pressed={c === cal.color} onClick={() => space.set(db.id, { cal: { ...cal, color: c } })}>{c === cal.color && <Check size={13} strokeWidth={3} />}</button>)}</div><CalendarDetails space={space} db={db} /></>}</>}
    {!plain && cal && <button className="item sep" onClick={() => { close(); go(space.id, 'calendar') }}><ArrowUpRight size={16} />Open the calendar</button>}{feed && <button className="item" onClick={feed}><Rss size={16} />Show this view in another calendar app</button>}{!plain && <p className="muted pad small">Everyone in this space sees the same databases on it.</p>}</>
}

