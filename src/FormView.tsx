import { useRef, useState } from 'react'
import { Check, Globe, Settings2 } from 'lucide-react'
import type { VP } from './Database'
import type { Prop } from './space'
import { COMPUTED, propsOf, readEmail, readPhone } from './values'
import { TYPES, Value } from './cells'
import { Lines } from './actions'
import { Menu, titleOf, toast } from './ui'
import { ShareLink } from './share'

/** A form for adding rows. Anyone who can edit this space can fill it in. */
export function FormView({ space, db, view, save, add }: VP) {
  const [name, setName] = useState(''), [vals, setVals] = useState<Record<string, any>>({}), [sent, setSent] = useState(0), [miss, setMiss] = useState<string[]>([]), [share, setShare] = useState(false)
  const now = useRef(vals), put = (v: Record<string, any>) => { now.current = v; setVals(v) } // what was typed last counts, even before the next drawing
  const can = propsOf(db).filter(p => !COMPUTED.includes(p.type)), fields = can.filter(p => !view.hidden?.includes(p.id)), must = view.required ?? []
  const toggle = (list: string[] = [], id: string) => list.includes(id) ? list.filter(x => x !== id) : [...list, id]
  const odd = (p: Prop, v = vals[p.id]) => typeof v === 'string' && (p.type === 'email' && !readEmail(v) ? 'an email address' : p.type === 'phone' && !readPhone(v) ? 'a phone number' : '')
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); if (e.target !== e.currentTarget) return // a small form inside a panel, such as the place search
    (document.activeElement as HTMLElement | null)?.blur(); const all = now.current
    const gone = fields.filter(p => must.includes(p.id) && all[p.id] === undefined || odd(p, all[p.id])).map(p => p.id); if (!name.trim()) gone.unshift('title'); setMiss(gone); if (gone.length) return
    const { ...rest } = all, back = Object.fromEntries(fields.filter(p => p.reverse && rest[p.id]).map(p => [p.id, rest[p.id]])); for (const k of Object.keys(back)) delete rest[k]
    const id = add(rest, false, { title: name.trim() }); for (const [k, v] of Object.entries(back)) space.setProp(id, k, v)
    setName(''); put({}); setSent(sent + 1); toast(`Added to ${titleOf(db)}.`)
  }
  return <form className="form-view" onSubmit={submit}><div className="form-top"><h2>{view.name === 'Form' ? titleOf(db) : view.name}</h2>{!space.readOnly && <Menu className="soft" title="Edit form" width={320} label={<><Settings2 size={16} />Edit form</>}>{() => <><label className="field">Introduction<Lines value={view.intro ?? ''} onSave={intro => save({ intro })} /></label><h4>Questions</h4>{can.map(p => { const on = !view.hidden?.includes(p.id); return <div key={p.id} className="pick"><label className="item"><input type="checkbox" className="check" checked={on} onChange={() => save({ hidden: toggle(view.hidden, p.id) })} />{p.name}</label>{on && p.type !== 'checkbox' && <label className="need"><input type="checkbox" className="check" checked={must.includes(p.id)} onChange={() => save({ required: toggle(must, p.id) })} />Required</label>}</div> })}<div className="sep" /><button className="item" onClick={() => setShare(true)}><Globe size={16} />Share this form with a link</button></>}</Menu>}</div>{share && <ShareLink kind="form" space={space} page={db.id} view={view.id} name={view.name === 'Form' ? titleOf(db) : view.name} onClose={() => setShare(false)} />}
    {view.intro && <p className="intro">{view.intro}</p>}
    <label className="field">Name<input value={name} aria-invalid={miss.includes('title') && !name.trim()} onChange={e => setName(e.target.value)} disabled={space.readOnly} /></label>{miss.includes('title') && !name.trim() && <p className="error small">Please fill this in.</p>}
    {fields.map(p => { const I = TYPES[p.type][1]; return <div key={p.id} className="field"><span className="q"><I size={15} />{p.name}{must.includes(p.id) && <span className="muted">Required</span>}</span><div className="answer"><Value key={sent + p.id} space={space} db={db.id} prop={p} v={vals[p.id]} set={v => put({ ...now.current, [p.id]: v === '' ? undefined : v })} off={space.readOnly} /></div>{miss.includes(p.id) && vals[p.id] === undefined && <p className="error small">Please fill this in.</p>}{miss.includes(p.id) && odd(p) && <p className="error small">This does not look like {odd(p)}.</p>}</div> })}
    <button className="btn" disabled={space.readOnly} onMouseDown={e => e.preventDefault() /* or a message going away as the field is left would move this from under the pointer */}><Check size={16} />Submit</button></form>
}
