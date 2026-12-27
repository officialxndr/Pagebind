import { createContext, Fragment, useContext, useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CalendarDays, CalendarPlus, Check, CircleDashed, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, Hash, IdCard, Link2, ListChecks, Mail, MapPin, Paperclip, Phone, Plus, Sigma, SquareFunction, SquareMousePointer, Star, Tag, Trash2, Type, Upload, UserRound, UserRoundPen, UserRoundPlus, X } from 'lucide-react'
import { addFile, COLORS, fileUrl, inTrash, statusOptions, type Calc, type FileRef, type Option, type Page, type Person, type Place, type Prop, type PropType, type Space, type Stage } from './space'
import { newId } from './config'
import { FUNCTIONS, parse, str, toIds, toNames } from './formula'
import { byStage, changeType, COMPUTED, dayOf, FORMATS, guessStage, endOf, isDay, newOption, onDay, plain, problem, propsOf, readEmail, readNumber, readPhone, showDate, showNumber, showTime, spanOf, STAGES, startOf, valueOf } from './values'
import { ActionList, runActions } from './actions'
import { REMIND } from './inbox'
import { go, Icon, Menu, TextField, titleOf, toast } from './ui'

export const TYPES: Record<PropType, [string, typeof Type]> = {
  text: ['Text', Type], number: ['Number', Hash], select: ['Select', Tag], multi: ['Multi-select', ListChecks], status: ['Status', CircleDashed], date: ['Date', CalendarDays], person: ['Person', UserRound], files: ['Files & media', Paperclip], checkbox: ['Checkbox', Check], url: ['URL', Link2], email: ['Email', Mail], phone: ['Phone', Phone], place: ['Place', MapPin],
  formula: ['Formula', SquareFunction], relation: ['Relation', ArrowUpRight], rollup: ['Rollup', Sigma], created: ['Created time', CalendarPlus], createdBy: ['Created by', UserRoundPlus], edited: ['Last edited time', Clock], editedBy: ['Last edited by', UserRoundPen], button: ['Button', SquareMousePointer], id: ['ID', IdCard],
}
/** Types whose value is picked in a small window. */
const PICKED: PropType[] = ['select', 'multi', 'status', 'person', 'relation', 'files', 'place']
const typeName = (t: PropType) => t === 'url' || t === 'id' ? TYPES[t][0] : TYPES[t][0].toLowerCase()
export const CALCS: Record<Calc, string> = { count: 'Count all', filled: 'Count filled in', sum: 'Sum', avg: 'Average', min: 'Smallest or earliest', max: 'Largest or latest', done: 'Percent done', list: 'List every value' }
export const Chip = ({ o }: { o: Option }) => <span className={'chip c-' + o.color}>{o.name}</span>
export const Avatar = ({ p, big }: { p?: Pick<Person, 'name' | 'color' | 'face'>; big?: boolean }) => {
  const pic = p?.face?.startsWith('data:image/') // nothing else may load, or a picture could tell its maker who looked
  return <span className={'avatar' + (big ? ' big' : '') + (p?.face ? pic ? ' pic' : ' emo' : '')} aria-hidden="true" style={{ background: p?.color }}>{pic ? <img src={p!.face} alt="" draggable={false} /> : p?.face ? [...p.face].slice(0, 12).join('') : ([...(p?.name ?? '?')][0] ?? '?').toUpperCase()}</span>
}
export const databases = (space: Space) => Object.values(space.snap.pages).filter(p => p.kind === 'db' && !inTrash(space.snap, p.id)).sort((a, b) => titleOf(a).localeCompare(titleOf(b)))

const Bar = ({ n, max = 100 }: { n: number; max?: number }) => <span className="meter" title={`${showNumber(n)} of ${showNumber(max)}`}><i><b style={{ width: `${Math.max(0, Math.min(1, n / (max || 100))) * 100}%` }} /></i>{showNumber(n)}</span>
function Stars({ n = 0, max = 5, name, set }: { n?: number; max?: number; name: string; set?: (n?: number) => void }) {
  const top = Math.max(1, Math.min(10, max)), l = Array.from({ length: top }, (_, i) => i + 1), draw = (i: number) => <Star size={16} className={i <= n ? 'full' : ''} />
  return set ? <span className="stars" role="group" aria-label={name}>{l.map(i => <button type="button" key={i} aria-label={`${i} of ${top}`} aria-pressed={i <= n} onClick={() => set(i === n ? undefined : i)}>{draw(i)}</button>)}</span> : <span className="stars" role="img" aria-label={`${n} of ${top}`}>{l.map(i => <span key={i}>{draw(i)}</span>)}</span>
}
/** A value drawn for reading. */
export function Draw({ space, prop, v }: { space: Space; prop: Prop; v: any }) {
  if (v === undefined || v === null || v === false && prop.type === 'checkbox') return null
  switch (prop.type) {
    case 'id': return <span className="row-id">{plain(space.snap, prop, v)}</span>
    case 'select': case 'multi': case 'status': return <>{[v].flat().map(id => prop.options?.find(o => o.id === id)).filter(o => !!o).map(o => <Chip key={o!.id} o={o!} />)}</>
    case 'person': case 'createdBy': case 'editedBy': { const p = space.snap.people[v]; return p ? <span className="who"><Avatar p={p} />{p.name}</span> : null }
    case 'relation': return <>{(v as string[]).map(id => <span key={id} className="rel"><Icon page={space.snap.pages[id]} size={14} />{titleOf(space.snap.pages[id])}</span>)}</>
    case 'files': return <>{(v as FileRef[]).map((f, i) => <span key={i} className="rel"><Paperclip size={14} />{f.name}</span>)}</>
    case 'place': return <span className="who"><MapPin size={15} />{(v as Place).name}</span>
    case 'checkbox': return <span className="who"><Check size={15} />{prop.name}</span>
  }
  if (isDay(v)) return <span>{showDate(v)}</span>
  if (typeof v === 'number') return prop.format === 'bar' ? <Bar n={v} max={prop.max} /> : prop.format === 'stars' ? <Stars n={v} max={prop.max} name={prop.name} /> : <span className="clip">{showNumber(v, prop)}</span>
  return <span className="clip">{str(v)}</span>
}
export const Show = ({ space, prop, row }: { space: Space; prop: Prop; row: Page }) => prop.type === 'created' || prop.type === 'edited' ? <span>{showTime(prop.type === 'created' ? row.created : row.updated)}</span> : <Draw space={space} prop={prop} v={valueOf(space.snap, row, prop)} />

function Choose({ space, db, prop, v, set, close }: { space: Space; db: string; prop: Prop; v: any; set: (v: any) => void; close: () => void }) {
  const [q, setQ] = useState(''), rel = prop.type === 'relation', person = prop.type === 'person', multi = prop.type === 'multi' || rel && !prop.one, on: string[] = v === undefined ? [] : [v].flat(), pages = space.snap.pages
  const list: { id: string; name: string; el: React.ReactNode }[] = person ? Object.values(space.snap.people).map(p => ({ id: p.id, name: p.name, el: <span className="who"><Avatar p={p} />{p.name}</span> }))
    : rel ? Object.values(pages).filter(p => p.parent === prop.to && p.kind === 'row' && !p.trashed).sort((a, b) => +on.includes(b.id) - +on.includes(a.id) || a.order - b.order).map(p => ({ id: p.id, name: titleOf(p), el: <span className="who"><Icon page={p} size={15} />{titleOf(p)}</span> }))
    : (prop.options ?? []).map(o => ({ id: o.id, name: o.name, el: <Chip o={o} /> }))
  const hits = list.filter(o => o.name.toLowerCase().includes(q.trim().toLowerCase()))
  const pick = (id: string) => { const has = on.includes(id); if (multi) set(has ? on.filter(x => x !== id) : [...on, id]); else { set(has ? undefined : rel ? [id] : id); close() } }
  const create = () => {
    const name = q.trim(); if (!name) return
    setQ('')
    if (rel) return pick(space.add({ parent: prop.to!, kind: 'row', title: name }))
    const o = { ...newOption(name, prop.options?.length ?? 0), ...(prop.type === 'status' && { group: guessStage(name) }) }, all = [...(prop.options ?? []), o]; space.setSchema(db, { ...prop, options: prop.type === 'status' ? byStage(all) : all }); pick(o.id)
  }
  if (rel && (!prop.to || !pages[prop.to] || inTrash(space.snap, prop.to))) return <p className="muted pad">Choose which database this points to, in the property’s settings.</p>
  const stage = (id?: string) => prop.type === 'status' && prop.options?.find(o => o.id === id)?.group || ''
  const canAdd = !person && !!q.trim() && !list.some(o => o.name.toLowerCase() === q.trim().toLowerCase())
  return <><input className="pop-q" aria-label="Find or add" placeholder={person ? 'Find a person' : rel ? `Find or add in ${titleOf(pages[prop.to!])}` : 'Find or add an option'} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (hits[0] && !canAdd) pick(hits[0].id); else create() } }} />
    {hits.slice(0, 60).map((o, i) => <Fragment key={o.id}>{stage(o.id) && stage(o.id) !== stage(hits[i - 1]?.id) && <h4>{STAGES[stage(o.id) as Stage]}</h4>}<div className="pick"><button className="item" aria-pressed={on.includes(o.id)} onClick={() => pick(o.id)}>{o.el}{on.includes(o.id) && <Check size={16} className="end" />}</button>{rel && <button className="ghost-btn" aria-label={`Open ${o.name}`} onClick={() => { close(); go(space.id, o.id) }}><ArrowUpRight size={16} /></button>}</div></Fragment>)}
    {hits.length > 60 && <p className="muted pad">Type to see more.</p>}
    {canAdd && <button className="item" onClick={create}><Plus size={16} />Add “{q.trim()}”</button>}
    {!hits.length && !canAdd && <p className="muted pad">{person ? 'Nobody by that name.' : rel ? 'Type a name to add the first one.' : 'Type to add the first option.'}</p>}</>
}

export async function download(f: FileRef) { try { const a = document.createElement('a'); a.href = await fileUrl(f.url); a.download = f.name; if (!f.url.startsWith('hl-file:')) { a.target = '_blank'; a.rel = 'noreferrer' } a.click() } catch (e: any) { toast(e.message) } }
function Files({ space, v = [], set, off }: { space: Space; v?: FileRef[]; set: (v: any) => void; off: boolean }) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), now = useRef(v); now.current = v
  return <>{v.map((f, i) => <div key={i} className="pick"><button className="item" onClick={() => download(f)}><Download size={16} /><span className="clip">{f.name}</span></button>{!off && <button className="ghost-btn" aria-label={`Remove ${f.name}`} onClick={() => set(v.filter((_, j) => j !== i))}><X size={16} /></button>}</div>)}
    {!off && <><button className="item" disabled={busy} onClick={() => input.current?.click()}><Upload size={16} />{busy ? 'Adding…' : 'Add files'}</button><input ref={input} type="file" multiple hidden onChange={async e => { const l = [...(e.target.files ?? [])]; e.target.value = ''; setBusy(true); try { const add: FileRef[] = []; for (const f of l) add.push({ name: f.name, url: await addFile(space.id, f) }); set([...now.current, ...add]) } catch (x: any) { toast(x.message) } finally { setBusy(false) } }} />
      <label className="field">Or paste a link<TextField value="" placeholder="https://" onSave={t => { t = t.trim(); if (/^https?:\/\//.test(t)) set([...v, { name: t.replace(/^https?:\/\//, '').slice(0, 60), url: t }]) }} /></label></>}
    {off && !v.length && <p className="muted pad">No files.</p>}</>
}
function PlaceEdit({ v, set, close }: { v?: Place; set: (v: any) => void; close: () => void }) {
  const [q, setQ] = useState(v?.name ?? ''), [hits, setHits] = useState<Place[] | null>(null), [note, setNote] = useState('')
  const find = async () => {
    const t = q.trim(), m = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/.exec(t); if (!t) { set(undefined); return close() }
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) { set({ name: t, lat: +m[1], lng: +m[2] }); return close() }
    setNote('Looking…'); setHits(null)
    try { const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=' + encodeURIComponent(t), { referrerPolicy: 'strict-origin-when-cross-origin' }); if (!r.ok) throw 0; const l = await r.json(); setHits(l.map((x: any) => ({ name: x.display_name, lat: +x.lat, lng: +x.lon }))); setNote(l.length ? '' : 'Nothing found. Try adding a town or country.') } catch { setNote('Could not reach the map search. Check your connection.') }
  }
  return <form onSubmit={e => { e.preventDefault(); void find() }}><input className="pop-q" aria-label="Place" placeholder="Address, or latitude, longitude" value={q} onChange={e => setQ(e.target.value)} />
    <button className="item"><MapPin size={16} />Find on the map</button><button type="button" className="item" onClick={() => { const t = q.trim(); set(t ? (t === v?.name ? v : { name: t }) : undefined); close() }}><Type size={16} />Keep as text only</button>
    {hits?.map((h, i) => <button type="button" key={i} className="item tall" onClick={() => { set({ ...h, name: h.name.split(', ').slice(0, 3).join(', ') }); close() }}>{h.name}</button>)}{note && <p className="muted pad">{note}</p>}{hits && <p className="muted pad small">Search by OpenStreetMap contributors</p>}</form>
}

/** Whether long text goes on to more lines, as it does on an item's page and in tables set to wrap. */
export const Wrap = createContext(false)
/** An editor for any value a person can set. Used in rows, forms and actions. */
export function Value({ space, db, prop, v, set, off = false, label }: { space: Space; db: string; prop: Prop; v: any; set: (v: any) => void; off?: boolean; label?: string }) {
  const name = label ?? prop.name, wrap = useContext(Wrap)
  if (prop.type === 'checkbox') return <input type="checkbox" className="check" aria-label={name} disabled={off} checked={!!v} onChange={e => set(e.target.checked || undefined)} />
  if (prop.type === 'date' && v && (prop.range || v.includes('/'))) {
    const a = startOf(v), b = v.includes('/') ? endOf(v) : '', one = (which: string, x: string, put: (x: string) => void, min?: string) => <label className="field">{which}<span className="when"><input type="date" aria-label={`${which} of ${name}`} value={x.slice(0, 10)} min={min} onChange={e => put(e.target.value && e.target.value + x.slice(10))} />{(prop.time || x[10] === 'T') && x && <input type="time" aria-label={`${which} time of ${name}`} value={x.slice(11)} onChange={e => put(x.slice(0, 10) + (e.target.value && 'T' + e.target.value))} />}</span></label>
    return off ? <span className="cell">{showDate(v)}</span> : <Menu className="cell clip" title={showDate(v)} width={prop.time || v.includes('T') ? 330 : 290} label={showDate(v)}>{close => <>{one('Start', a, x => set(x ? b ? onDay(x.slice(0, 10), a.slice(0, 10) + '/' + b).replace(/^[^/]*/, x) : x : undefined))}{one('End', b, x => set(spanOf(a, x)), a.slice(0, 10))}{b && <button className="item" onClick={() => set(a)}><X size={16} />Remove the end</button>}<button className="item" onClick={() => { set(undefined); close() }}><Trash2 size={16} />Clear</button></>}</Menu>
  }
  if (prop.type === 'date') { const d = v ? dayOf(v) : '', t = v?.slice(11) ?? '', day = <input type="date" className={'cell' + (v ? '' : ' blank')} aria-label={name} disabled={off} value={d} onChange={e => set(e.target.value && t ? `${e.target.value}T${t}` : e.target.value)} />
    return (prop.time || t) && v ? <span className="cell-wrap when">{day}<input type="time" className={'cell' + (t ? '' : ' blank')} aria-label={`Time of ${name}`} disabled={off} value={t} onChange={e => set(e.target.value ? `${d}T${e.target.value}` : d)} /></span> : day }
  if (prop.type === 'number' && prop.format === 'stars') return <Stars n={v} max={prop.max} name={name} set={off ? undefined : set} />
  if (PICKED.includes(prop.type)) {
    const inner = v === undefined ? <span className="blank-text">Empty</span> : <Draw space={space} prop={prop} v={v} />
    if (off && prop.type !== 'files') return <div className="cell chips">{inner}</div>
    return <Menu className="cell chips" title={name} width={prop.type === 'place' || prop.type === 'relation' ? 300 : 240} label={inner}>{close => prop.type === 'files' ? <Files space={space} v={v} set={set} off={off} /> : prop.type === 'place' ? <PlaceEdit v={v} set={set} close={close} /> : <Choose space={space} db={db} prop={prop} v={v} set={set} close={close} />}</Menu>
  }
  const t = String(v ?? ''), mail = prop.type === 'email' && readEmail(t), tel = prop.type === 'phone' && readPhone(t)
  const link = prop.type === 'url' && /^https?:\/\//.test(t) ? t : mail ? 'mailto:' + mail : tel ? 'tel:' + tel.replace(/(x|ext\.?|#)\s*(\d+)$/i, ';ext=$2').replace(/[^\d+;=ext]/g, '') : '', L = mail ? Mail : tel ? Phone : Link2
  if (wrap && prop.type === 'text') return <TextField tall className="cell" aria-label={name} placeholder="Empty" disabled={off} value={t} onSave={t => set(t.trim() || undefined)} />
  return <span className="cell-wrap"><TextField className={'cell' + (prop.type === 'number' ? ' num' : '')} aria-label={name} placeholder="Empty" disabled={off} shown={prop.type === 'number' && prop.format && typeof v === 'number' ? showNumber(v, prop.format === 'bar' ? undefined : prop) : undefined} inputMode={prop.type === 'number' ? 'decimal' : prop.type === 'url' ? 'url' : prop.type === 'email' ? 'email' : prop.type === 'phone' ? 'tel' : undefined} value={v === undefined ? '' : String(v)}
    onSave={t => { if (prop.type !== 'number') return set(t.trim() || undefined); const n = readNumber(t); if (!t.trim()) set(undefined); else if (n !== undefined) set(n); else toast(`“${t}” is not a number, so it was not saved.`) }} />{prop.format === 'bar' && typeof v === 'number' && <span className="meter slim"><i><b style={{ width: `${Math.max(0, Math.min(1, v / (prop.max || 100))) * 100}%` }} /></i></span>}{link && <a href={link} target="_blank" rel="noreferrer" aria-label={(mail ? 'Email ' : tel ? 'Call ' : 'Open ') + t}><L size={15} /></a>}</span>
}
export function Cell({ space, db, row, prop }: { space: Space; db: string; row: Page; prop: Prop }) {
  if (prop.type === 'button') return <button className="btn plain run" disabled={space.readOnly || !prop.actions?.length} title={prop.actions?.length ? undefined : 'Choose what this button does in the property’s settings'} onClick={() => runActions(space, prop.actions ?? [], { row: row.id })}>{prop.name}</button>
  const v = valueOf(space.snap, row, prop)
  if (COMPUTED.includes(prop.type)) { const why = v === undefined && prop.type !== 'created' ? problem(space.snap, row, prop) : ''; return <div className="cell chips made" title={why || undefined}>{why ? <span className="oops">{why}</span> : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : <Show space={space} prop={prop} row={row} />}</div> }
  return <Value space={space} db={db} prop={prop} v={v} set={x => space.setProp(row.id, prop.id, x)} off={space.readOnly} label={PICKED.includes(prop.type) ? `${prop.name} of ${titleOf(row)}` : prop.name} />
}

/** Everything known about an item, on its own page. Properties can be set to stay out of the way there. */
export function RowProps({ space, db, row, children }: { space: Space; db: Page; row: Page; children?: React.ReactNode }) {
  const [all, setAll] = useState(false), l = propsOf(db), away = row.kind === 'template' ? [] : l.filter(p => p.show === 'never' || p.show === 'filled' && (valueOf(space.snap, row, p) ?? '') === ''), shown = all ? l : l.filter(p => !away.includes(p))
  return <Wrap.Provider value={true}><div className="props">{shown.map(p => <div key={p.id}><PropHead space={space} db={db} prop={p} /><Cell space={space} db={db.id} row={row} prop={p} /></div>)}
    {!!away.length && !space.guest && <button className="more-props" aria-expanded={all} onClick={() => setAll(!all)}><ChevronDown size={15} />{all ? 'Show less' : `${away.length} more ${away.length === 1 ? 'property' : 'properties'}`}</button>}{children}</div></Wrap.Provider>
}

// ---------------------------------------------------------------- property settings
export function AddProp({ space, db, icon }: { space: Space; db: Page; icon?: boolean }) {
  if (db.locked) return null
  return <Menu className={icon ? 'ghost-btn' : 'item'} title="Add a property" width={280} label={<><Plus size={16} />{!icon && 'Add a property'}</>}>{close => <NewProp space={space} db={db} close={close} />}</Menu>
}
function NewProp({ space, db, close }: { space: Space; db: Page; close: () => void }) {
  const [made, setMade] = useState(''), p = db.schema[made]
  if (p) return <PropSettings space={space} db={db} prop={p} close={close} fresh />
  return <TypeList pick={t => { const id = newId(); let name = TYPES[t][0]; for (let i = 2; propsOf(db).some(p => p.name === name); i++) name = `${TYPES[t][0]} ${i}`; space.setSchema(db.id, { id, name, type: t, order: Math.max(0, ...propsOf(db).map(p => p.order)) + 1, ...((t === 'select' || t === 'multi') && { options: [] }), ...(t === 'status' && { options: statusOptions() }) }); setMade(id) }} />
}
const TypeList = ({ pick, now }: { pick: (t: PropType) => void; now?: PropType }) => <div className="types">{(Object.keys(TYPES) as PropType[]).map(t => { const [n, I] = TYPES[t]; return <button key={t} className="item" aria-pressed={t === now} onClick={() => pick(t)}><I size={16} />{n}{t === now && <Check size={16} className="end" />}</button> })}</div>

/** The name of a property. Opens its settings. */
export function PropHead({ space, db, prop, extra }: { space: Space; db: Page; prop: Prop; extra?: (close: () => void) => React.ReactNode }) {
  const I = TYPES[prop.type][1], inner = <><I size={15} /><span className="clip">{prop.name}</span></>
  if (space.readOnly || db.locked) return <span className="prop-head">{inner}</span>
  return <Menu className="prop-head" title={`Property: ${prop.name}`} right width={290} label={inner}>{close => <PropSettings space={space} db={db} prop={prop} close={close} extra={extra?.(close)} />}</Menu>
}
function PropSettings({ space, db, prop, close, fresh, extra }: { space: Space; db: Page; prop: Prop; close: () => void; fresh?: boolean; extra?: React.ReactNode }) {
  const [types, setTypes] = useState(false), list = propsOf(db), i = list.findIndex(p => p.id === prop.id), put = (p: Partial<Prop>) => space.setSchema(db.id, { ...prop, ...p }), I = TYPES[prop.type][1], status = prop.type === 'status', name = useRef<HTMLDivElement>(null)
  useEffect(() => { if (fresh) name.current?.querySelector('input')?.select() }, [fresh])
  const swap = (o?: Prop) => { if (o) { put({ order: o.order }); space.setSchema(db.id, { ...o, order: prop.order }) } }
  const change = (t: PropType) => { setTypes(false); if (t === prop.type) return; const r = changeType(space, db, prop, t); toast(r.lost ? `${r.lost} ${r.lost === 1 ? 'value does' : 'values do'} not fit as ${typeName(t)}, so ${r.lost === 1 ? 'it was' : 'they were'} left out.` : `“${prop.name}” is now ${typeName(t)}.`, { label: 'Undo', run: r.undo }) }
  if (types) return <><button className="item" onClick={() => setTypes(false)}><ChevronLeft size={16} />Back</button><h4>Change type to</h4><TypeList now={prop.type} pick={change} /></>
  return <><div ref={name}><label className="field">Name<TextField value={prop.name} onSave={v => v.trim() && put({ name: v.trim() })} /></label></div>
    <button className="item" onClick={() => setTypes(true)}><I size={16} />Type<span className="end muted">{TYPES[prop.type][0]}</span><ChevronRight size={15} /></button>{extra}
    {['number', 'formula', 'rollup'].includes(prop.type) && <><label className="field">Show numbers as<select value={prop.format ?? ''} onChange={e => put({ format: e.target.value || undefined, max: undefined })}>{Object.entries(FORMATS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>{(prop.format === 'bar' || prop.format === 'stars') && <label className="field">{prop.format === 'bar' ? 'A full bar is' : 'Out of'}<TextField inputMode="numeric" value={String(prop.max ?? (prop.format === 'bar' ? 100 : 5))} onSave={t => { const n = readNumber(t); if (n && n > 0) put({ max: prop.format === 'stars' ? Math.min(10, Math.round(n)) : n }) }} /></label>}</>}
    {prop.type === 'id' && <><label className="field">Prefix<TextField value={prop.prefix ?? ''} placeholder="None" onSave={v => put({ prefix: v.trim().replace(/-+$/, '').slice(0, 12) || undefined })} /></label><p className="muted pad">Every item gets the next number by itself, like {prop.prefix || 'TASK'}-12. A number is never used again.</p></>}
    {prop.type === 'date' && <label className="item"><input type="checkbox" className="check" checked={!!prop.time} onChange={e => put({ time: e.target.checked || undefined })} />Include a time</label>}{prop.type === 'date' && <label className="item"><input type="checkbox" className="check" checked={!!prop.range} onChange={e => put({ range: e.target.checked || undefined })} />Include an end date</label>}{prop.type === 'date' && <label className="field">Remind<select value={prop.remind ?? ''} onChange={e => put({ remind: e.target.value || undefined })}><option value="">Off</option>{Object.entries(REMIND).filter(([k]) => prop.time || !['at', 'quarter', 'hour'].includes(k)).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></label>}
    {prop.type !== 'button' && <label className="field">On an item’s page<select value={prop.show ?? ''} onChange={e => put({ show: (e.target.value || undefined) as Prop['show'] })}><option value="">Always show</option><option value="filled">Hide when empty</option><option value="never">Always hide</option></select></label>}
    {prop.options && <><h4>{status ? 'Options, and what each counts as' : 'Options'}</h4>{prop.options.map(o => { const edit = (p: Partial<Option> | null) => { const l = p ? prop.options!.map(x => x.id === o.id ? { ...x, ...p } : x) : prop.options!.filter(x => x.id !== o.id); put({ options: status ? byStage(l) : l }) }; return <div key={o.id} className="option"><button className={'swatch c-' + o.color} aria-label={`Change colour of ${o.name}`} onClick={() => edit({ color: COLORS[(COLORS.indexOf(o.color) + 1) % COLORS.length] })} /><TextField aria-label="Option name" value={o.name} onSave={v => v.trim() && edit({ name: v.trim() })} />{status && <select aria-label={`${o.name} counts as`} title="Counts as" value={o.group ?? 'doing'} onChange={e => edit({ group: e.target.value as Stage })}>{Object.entries(STAGES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}<button aria-label={`Delete ${o.name}`} onClick={() => edit(null)}><X size={15} /></button></div> })}
      <button className="item" onClick={() => { const l = [...prop.options!, { ...newOption(`Option ${prop.options!.length + 1}`, prop.options!.length), ...(status && { group: 'doing' as Stage }) }]; put({ options: status ? byStage(l) : l }) }}><Plus size={16} />Add an option</button></>}
    {prop.type === 'relation' && <RelationSettings space={space} db={db} prop={prop} put={put} />}{prop.type === 'rollup' && <RollupSettings space={space} db={db} prop={prop} put={put} />}{prop.type === 'formula' && <FormulaSettings space={space} db={db} prop={prop} put={put} />}
    {prop.type === 'button' && <><h4>When pressed</h4><ActionList space={space} db={db} actions={prop.actions ?? []} save={actions => put({ actions })} /></>}
    <div className="sep" />{i > 0 && <button className="item" onClick={() => swap(list[i - 1])}><ChevronLeft size={16} />Move earlier</button>}{i < list.length - 1 && <button className="item" onClick={() => swap(list[i + 1])}><ChevronRight size={16} />Move later</button>}
    <button className="item danger" onClick={() => { const other = prop.pair && prop.to ? space.snap.pages[prop.to]?.schema[prop.pair] : undefined; space.dropSchema(db.id, prop.id); close(); toast(`“${prop.name}” deleted.`, { label: 'Undo', run: () => { space.setSchema(db.id, prop); if (other) space.setSchema(prop.to!, other) } }) }}><Trash2 size={16} />Delete property</button>
    {fresh && <button className="btn done" onClick={close}>Done</button>}</>
}
type SP = { space: Space; db: Page; prop: Prop; put: (p: Partial<Prop>) => void }

/** Point a relation at a database, with its other half there. */
export function relate(space: Space, db: Page, prop: Prop, to: string, backName = titleOf(db)) {
  const pair = newId(), target = space.snap.pages[to]
  space.edit(() => {
    if (prop.pair && prop.to) space.dropSchema(prop.to, prop.pair, true)
    for (const r of Object.values(space.snap.pages)) if (r.parent === db.id && r.props[prop.id]) (space.pages.get(r.id)?.get('props'))?.delete(prop.id)
    space.setSchema(db.id, { ...prop, type: 'relation', to, pair, reverse: undefined })
    space.setSchema(to, { id: pair, name: backName, type: 'relation', to: db.id, pair: prop.id, reverse: true, order: Math.max(0, ...propsOf(target).map(p => p.order)) + 2 })
  })
}
function RelationSettings({ space, db, prop, put }: SP) {
  const other = space.snap.pages[prop.to ?? '']
  if (prop.reverse) return <p className="muted pad">The other side of “{other?.schema[prop.pair ?? '']?.name}” in {titleOf(other)}. Changing either one changes both.</p>
  return <><label className="field">Points to<select value={prop.to ?? ''} onChange={e => e.target.value && relate(space, db, prop, e.target.value)}><option value="">Choose a database…</option>{databases(space).map(d => <option key={d.id} value={d.id}>{titleOf(d)}{d.id === db.id && ' (this one)'}</option>)}</select></label>
    {other && <><label className="item"><input type="checkbox" className="check" checked={!!prop.pair} onChange={e => { if (e.target.checked) { const id = newId(); space.setSchema(other.id, { id, name: titleOf(db), type: 'relation', to: db.id, pair: prop.id, reverse: true, order: Math.max(0, ...propsOf(other).map(p => p.order)) + 1 }); put({ pair: id }) } else { space.dropSchema(other.id, prop.pair!, true); put({ pair: undefined }) } }} />Show on {titleOf(other)} too</label>
      <label className="item"><input type="checkbox" className="check" checked={!!prop.one} onChange={e => put({ one: e.target.checked || undefined })} />Only one per row</label></>}</>
}
function RollupSettings({ space, db, prop, put }: SP) {
  const rels = propsOf(db).filter(p => p.type === 'relation' && p.to), other = space.snap.pages[db.schema[prop.via ?? '']?.to ?? '']
  if (!rels.length) return <p className="muted pad">A rollup adds up rows from a related database. Add a Relation property first.</p>
  return <><label className="field">Look through<select value={prop.via ?? ''} onChange={e => put({ via: e.target.value || undefined, of: undefined })}><option value="">Choose a relation…</option>{rels.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="field">Work out<select value={prop.calc ?? 'count'} onChange={e => put({ calc: e.target.value as Calc })}>{Object.entries(CALCS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
    {other && prop.calc && prop.calc !== 'count' && <label className="field">Of<select value={prop.of ?? ''} onChange={e => put({ of: e.target.value || undefined })}><option value="">{prop.calc === 'done' ? 'Its status' : 'Choose a property…'}</option><option value="title">Name</option>{propsOf(other).filter(p => p.type !== 'button').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</>
}
function FormulaSettings({ space, db, prop, put }: SP) {
  const props = [{ id: 'title', name: 'Name' }, ...propsOf(db).filter(p => p.id !== prop.id && p.type !== 'button')], [t, setT] = useState(() => toNames(prop.formula ?? '', props)), box = useRef<HTMLTextAreaElement>(null)
  const ids = toIds(t, props), row = Object.values(space.snap.pages).find(r => r.parent === db.id && r.kind === 'row' && !r.trashed)
  let err = '', out = ''
  if (t.trim()) try { parse(ids); if (row) { err = problem(space.snap, row, { ...prop, formula: ids }); const v = valueOf(space.snap, row, { ...prop, formula: ids }); out = v === undefined ? 'empty' : plain(space.snap, { ...prop, type: 'text' }, v) } } catch (e: any) { err = e.message }
  const save = () => { if (ids !== (prop.formula ?? '')) put({ formula: ids }) }
  const insert = (s: string) => { const b = box.current!, a = b.selectionStart, n = t.slice(0, a) + s + t.slice(b.selectionEnd); setT(n); put({ formula: toIds(n, props) }); setTimeout(() => { b.focus(); b.setSelectionRange(a + s.length, a + s.length) }) }
  return <><label className="field">Formula<textarea ref={box} className="formula" rows={3} spellCheck={false} placeholder={'prop("Cost") * 1.2'} value={t} onChange={e => setT(e.target.value)} onBlur={save} /></label>
    {err ? <p className="error small">{err}</p> : out && <p className="muted pad small">{titleOf(row)}: <b>{out}</b></p>}
    <h4>Properties</h4><div className="inserts">{props.map(p => <button key={p.id} onClick={() => insert(`prop("${p.name.replace(/["\\]/g, '\\$&')}")`)}>{p.name}</button>)}</div>
    <h4>Functions</h4><div className="inserts">{FUNCTIONS.map(f => <button key={f} onClick={() => insert(f.replace(/…/, ''))}>{f}</button>)}</div></>
}
