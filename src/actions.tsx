import { useState } from 'react'
import { Plus, X, Zap } from 'lucide-react'
import { inTrash, type Action, type Auto, type Page, type Prop, type Space } from './space'
import { config, newId } from './config'
import { addDays, COMPUTED, iso, propsOf, statusProp } from './values'
import { again } from './repeat'
import { databases, Value } from './cells'
import { copyBody, duplicate, kindFor } from './templates'
import { Dialog, go, TextField, titleOf, toast } from './ui'

// ---------------------------------------------------------------- doing
/** Some values are worked out at the moment an action runs. */
const LATER: [string, string][] = [['@today', 'Today'], ['@tomorrow', 'Tomorrow'], ['@week', 'In a week']]
function resolve(p: Prop, v: any, was: any) {
  if (v === '@today') return iso(); if (v === '@tomorrow') return addDays(iso(), 1); if (v === '@week') return addDays(iso(), 7)
  if (v === '@me') return config.me?.id
  if (v === '@flip') return !was || undefined
  return p.type === 'multi' && v !== undefined ? [v].flat() : v
}
/** The same words always give the same id, so two devices running one schedule make one row, not two. */
export function idFrom(s: string) { let out = ''; for (let n = 0; n < 3; n++) { let a = 0xdeadbeef ^ n, b = 0x41c6ce57 ^ n; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); out += (a >>> 0).toString(16).padStart(8, '0') } return out.slice(0, 20) }

export function runActions(space: Space, actions: Action[], at: { row?: string; page?: string; stamp?: string } = {}) {
  if (space.readOnly) return
  const s = () => space.snap, here = at.row ?? at.page; let made = '', skipped = 0
  for (const a of actions) {
    const id = at.stamp ? idFrom(at.stamp + a.id) : newId()
    if (a.do === 'add') {
      const db = s().pages[a.db ?? '']; if (!db || inTrash(s(), db.id)) { skipped++; continue }
      const props: Record<string, any> = {}
      for (const [k, v] of Object.entries(a.props ?? {})) { const p = db.schema[k], x = p && resolve(p, v, undefined); if (x !== undefined) props[k] = x }
      const t = a.template && s().pages[a.template]
      space.add({ parent: db.id, kind: 'row', icon: t ? t.icon : '', title: a.title || (t ? t.title : ''), props: { ...(t ? t.props : {}), ...props } }, id); made = titleOf(db)
      if (t) void copyBody(space, t.id, id)
    } else if (a.do === 'set') {
      const row = s().pages[at.row ?? ''], p = s().pages[row?.parent ?? '']?.schema[a.prop ?? '']; if (!row || !p) { skipped++; continue }
      space.setProp(row.id, p.id, resolve(p, a.value, row.props[p.id]))
    } else if (a.do === 'page') {
      const t = a.template ? s().pages[a.template] : undefined, parent = here && s().pages[here] ? here : null
      if (t) void duplicate(space, t.id, { parent, kind: kindFor(t), title: a.title || t.title }).then(n => { if (!at.stamp) go(space.id, n) }).catch(e => toast(e.message))
      else { space.add({ parent, title: a.title ?? '' }, id); if (!at.stamp) go(space.id, id) }
    } else if (a.do === 'open') { if (a.page && s().pages[a.page]) go(space.id, a.page); else skipped++ }
    else if (a.do === 'text') { if (here && a.text) void import('./Editor').then(m => m.fill(space, here, a.text!)).catch(e => toast(e.message)); else skipped++ }
  }
  if (skipped) toast('Part of this could not run, because something it uses was deleted or not chosen yet.'); else if (made && !at.stamp && actions.every(a => a.do === 'add')) toast(`Added to ${made}.`)
}

/** Automations run on the device where the change was made, once, and never set each other off. */
export function watch(space: Space) {
  const run = (a: Auto, at: Parameters<typeof runActions>[2]) => { space.quiet++; try { runActions(space, a.actions, at) } finally { space.quiet-- } }
  space.onLocal = e => {
    const row = space.snap.pages[e.row], db = space.snap.pages[row?.parent ?? '']; if (row?.repeat && db && e.prop === statusProp(db)?.id) again(space, row, db)
    if (!db?.autos?.length) return
    for (const a of db.autos) if (!a.off && a.on === e.type && (a.on === 'added' || a.prop === e.prop && (a.to === undefined || [e.now].flat().includes(a.to) || a.to === 'yes' && e.now === true || a.to === 'no' && !e.now))) run(a, { row: e.row })
  }
  const tick = () => {
    if (space.readOnly || !space.current) return
    for (const db of Object.values(space.snap.pages)) for (const a of db.autos ?? []) {
      if (a.off || a.on === 'added' || a.on === 'changed' || inTrash(space.snap, db.id)) continue
      const now = period(a); if (new Date().getHours() < (a.at ?? 8) && now === iso() || space.meta.get('ran:' + a.id) === now) continue
      space.edit(() => space.meta.set('ran:' + a.id, now)); run(a, { stamp: a.id + now })
    }
  }
  const t = setInterval(tick, 30_000), first = setTimeout(tick, 4000)
  return () => { clearInterval(t); clearTimeout(first); space.onLocal = undefined }
}
/** The first day of the stretch a schedule is in: today, this Monday, or the first of the month. */
const period = (a: Auto) => { const d = new Date(); if (a.on === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); if (a.on === 'month') d.setDate(1); return iso(d) }

// ---------------------------------------------------------------- choosing
const KINDS: Record<Action['do'], string> = { add: 'Add a row', set: 'Change a property', page: 'Make a page', open: 'Open a page', text: 'Add text to this page' }
/** A list of things to do. db is given when it runs on one of that database's rows. */
export function ActionList({ space, db, actions, save, still }: { space: Space; db?: Page; actions: Action[]; save: (a: Action[]) => void; still?: boolean }) {
  const pages = space.snap.pages, put = (i: number, p: Partial<Action>) => save(actions.map((a, j) => j === i ? { ...a, ...p } : a))
  const kinds = (Object.keys(KINDS) as Action['do'][]).filter(k => (k !== 'set' || db) && !(still && (k === 'open' || k === 'set' || k === 'text')))
  return <div className="actions">{actions.map((a, i) => { const target = pages[a.db ?? ''], p = db?.schema[a.prop ?? '']
    return <div key={a.id} className="action"><div className="pick"><select aria-label="What to do" value={a.do} onChange={e => put(i, { do: e.target.value as Action['do'], db: undefined, prop: undefined, props: undefined, value: undefined, page: undefined, template: undefined })}>{kinds.map(k => <option key={k} value={k}>{KINDS[k]}</option>)}</select><button className="ghost-btn" aria-label="Remove this step" onClick={() => save(actions.filter((_, j) => j !== i))}><X size={16} /></button></div>
      {a.do === 'add' && <><label className="field">To<select value={a.db ?? ''} onChange={e => put(i, { db: e.target.value || undefined, props: undefined, template: undefined })}><option value="">Choose a database…</option>{databases(space).map(d => <option key={d.id} value={d.id}>{titleOf(d)}</option>)}</select></label>
        {target && <><label className="field">Name of the new row<TextField value={a.title ?? ''} onSave={title => put(i, { title })} /></label><Templates space={space} db={target.id} v={a.template} set={template => put(i, { template })} /><Sets space={space} db={target} v={a.props ?? {}} set={props => put(i, { props })} /></>}</>}
      {a.do === 'set' && db && <><label className="field">Property<select value={a.prop ?? ''} onChange={e => put(i, { prop: e.target.value || undefined, value: undefined })}><option value="">Choose…</option>{settable(db).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{p && <div className="field">To<Later space={space} db={db.id} p={p} v={a.value} set={value => put(i, { value })} flip /></div>}</>}
      {a.do === 'page' && <><label className="field">Name of the page<TextField value={a.title ?? ''} onSave={title => put(i, { title })} /></label><Templates space={space} v={a.template} set={template => put(i, { template })} /></>}
      {a.do === 'open' && <label className="field">Page<select value={a.page ?? ''} onChange={e => put(i, { page: e.target.value || undefined })}><option value="">Choose…</option>{Object.values(pages).filter(x => (x.kind === 'page' || x.kind === 'db') && !inTrash(space.snap, x.id)).sort((x, y) => titleOf(x).localeCompare(titleOf(y))).map(x => <option key={x.id} value={x.id}>{titleOf(x)}</option>)}</select></label>}
      {a.do === 'text' && <label className="field">Text, with Markdown if you like<Lines value={a.text ?? ''} onSave={text => put(i, { text })} /></label>}</div> })}
    <button className="item" onClick={() => save([...actions, { id: newId(), do: db ? 'set' : 'add' } as Action].map(a => a.do === 'set' && still ? { ...a, do: 'add' as const } : a))}><Plus size={16} />Add a step</button></div>
}
export function Lines({ value, onSave, rows = 3 }: { value: string; onSave: (v: string) => void; rows?: number }) { const [v, setV] = useState(value); return <textarea rows={rows} value={v} onChange={e => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} /> }
const settable = (db: Page) => propsOf(db).filter(p => !COMPUTED.includes(p.type) && p.type !== 'files' && p.type !== 'place')
export const templatesOf = (space: Space, db: string | null) => Object.values(space.snap.pages).filter(p => p.kind === 'template' && p.parent === db && !p.trashed).sort((a, b) => a.order - b.order)
const Templates = ({ space, db = null, v, set }: { space: Space; db?: string | null; v?: string; set: (v?: string) => void }) => { const l = templatesOf(space, db); return l.length ? <label className="field">Start from a template<select value={v ?? ''} onChange={e => set(e.target.value || undefined)}><option value="">None</option>{l.map(t => <option key={t.id} value={t.id}>{titleOf(t)}</option>)}</select></label> : null }
function Later({ space, db, p, v, set, flip }: { space: Space; db: string; p: Prop; v: any; set: (v: any) => void; flip?: boolean }) {
  const quick = p.type === 'date' ? LATER : p.type === 'person' ? [['@me', 'Whoever runs this']] : p.type === 'checkbox' && flip ? [['@flip', 'Tick, or untick if ticked']] : []
  const auto = typeof v === 'string' && v.startsWith('@')
  return <div className="later">{!!quick.length && <select aria-label={`How to fill ${p.name}`} value={auto ? v : ''} onChange={e => set(e.target.value || undefined)}><option value="">{p.type === 'checkbox' ? 'Always the same' : 'Always this:'}</option>{quick.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}{!auto && <Value space={space} db={db} prop={p} v={v} set={set} />}</div>
}
function Sets({ space, db, v, set }: { space: Space; db: Page; v: Record<string, any>; set: (v: Record<string, any>) => void }) {
  const [open, setOpen] = useState(() => Object.keys(v)), list = settable(db), rest = list.filter(p => !open.includes(p.id))
  return <>{open.map(id => db.schema[id]).filter(Boolean).map(p => <div key={p.id} className="field">{p.name}<Later space={space} db={db.id} p={p} v={v[p.id]} set={x => { const n = { ...v, [p.id]: x }; if (x === undefined) delete n[p.id]; set(n) }} /></div>)}
    {!!rest.length && <select className="add-set" aria-label="Fill in a property" value="" onChange={e => setOpen([...open, e.target.value])}><option value="">Fill in a property…</option>{rest.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}</>
}

const WHEN: Record<Auto['on'], string> = { added: 'A row is added', changed: 'A property changes', day: 'Every day', week: 'Every Monday', month: 'On the 1st of each month' }
export function Automations({ space, db, onClose }: { space: Space; db: Page; onClose: () => void }) {
  const list = db.autos ?? [], save = (autos: Auto[]) => space.set(db.id, { autos }), put = (id: string, p: Partial<Auto>) => save(list.map(a => a.id === id ? { ...a, ...p } : a)), [open, setOpen] = useState(list[0]?.id ?? '')
  const timed = (a: Auto) => a.on === 'day' || a.on === 'week' || a.on === 'month'
  const start = (a: Auto) => { if (timed(a) && (period(a) !== iso() || new Date().getHours() >= (a.at ?? 8))) space.edit(() => space.meta.set('ran:' + a.id, period(a))) } // the stretch already under way does not count
  return <Dialog className="finder autos" onClose={onClose} label="Automations"><div className="dialog-head"><h2>Automations</h2><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div><div className="body">
    {!list.length && <p className="muted">An automation does something for you when a row changes, or on a schedule. For example: when Status becomes Done, fill in the finish date.</p>}
    {list.map(a => { const p = db.schema[a.prop ?? '']; return <section key={a.id} className={'auto' + (a.off ? ' off' : '')}><header><button className="auto-name" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? '' : a.id)}><Zap size={17} /><b>{a.name}</b><span className="muted">{WHEN[a.on]}</span></button><label className="switch-on"><input type="checkbox" className="check" checked={!a.off} aria-label={`${a.name} is on`} onChange={e => { put(a.id, { off: !e.target.checked || undefined }); if (e.target.checked) start(a) }} />On</label></header>
      {open === a.id && <div><label className="field">Name<TextField value={a.name} onSave={v => v.trim() && put(a.id, { name: v.trim() })} /></label>
        <label className="field">When<select value={a.on} onChange={e => { const n = { ...a, on: e.target.value as Auto['on'], prop: undefined, to: undefined }; if (timed(n)) n.actions = n.actions.filter(x => x.do === 'add' || x.do === 'page'); put(a.id, n); start(n) }}>{Object.entries(WHEN).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        {a.on === 'changed' && <><label className="field">Property<select value={a.prop ?? ''} onChange={e => put(a.id, { prop: e.target.value || undefined, to: undefined })}><option value="">Choose…</option>{propsOf(db).filter(x => !COMPUTED.includes(x.type) && !x.reverse).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {p && ['select', 'multi', 'status', 'person', 'checkbox'].includes(p.type) && <label className="field">Becomes<select value={a.to ?? ''} onChange={e => put(a.id, { to: e.target.value || undefined })}><option value="">Anything</option>{(p.type === 'checkbox' ? [{ id: 'yes', name: 'Ticked' }, { id: 'no', name: 'Not ticked' }] : p.type === 'person' ? Object.values(space.snap.people) : p.options ?? []).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}</>}
        {timed(a) && <><label className="field">From<select value={a.at ?? 8} onChange={e => { const n = { ...a, at: Number(e.target.value) }; put(a.id, n); start(n) }}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label><p className="muted small">Runs once, the next time Pagebind is open on any of your devices after this time.</p></>}
        <h4>Then</h4><ActionList space={space} db={timed(a) ? undefined : db} still={timed(a)} actions={a.actions} save={actions => put(a.id, { actions })} />
        <button className="item danger sep" onClick={() => { const was = list; save(list.filter(x => x.id !== a.id)); toast(`“${a.name}” deleted.`, { label: 'Undo', run: () => save(was) }) }}><X size={16} />Delete automation</button></div>}</section> })}
    <button className="btn" onClick={() => { const id = newId(); save([...list, { id, name: `Automation ${list.length + 1}`, on: 'changed', actions: [] }]); setOpen(id) }}><Plus size={16} />New automation</button></div></Dialog>
}
