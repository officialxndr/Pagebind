// What a visitor with a public link sees. Nothing here signs in, syncs, or stores anything on their device.
import { lazy, Suspense, useEffect, useState } from 'react'
import { Check, Send } from 'lucide-react'
import { call } from './config'
import { filesFrom, kids, Space, useSnap } from './space'
import { RowProps } from './cells'
import { CoverOf, Credit } from './covers'
import { Database, SubItems } from './Database'
import { LOOKS } from './page'
import { Outline } from './outline'
import { Glyph, Icon, titleOf } from './ui'

const Editor = lazy(() => import('./Editor').then(m => ({ default: m.Editor })))
interface Field { id: string; name: string; type: 'text' | 'number' | 'select' | 'multi' | 'status' | 'date' | 'checkbox' | 'url' | 'email' | 'phone'; time?: boolean; must: boolean; options?: { id: string; name: string }[] }
interface FormOf { kind: 'form'; title: string; intro: string; icon: string; fields: Field[] }
const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, ''), bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

export function Public({ token }: { token: string }) {
  const [form, setForm] = useState<FormOf | null>(null), [space, setSpace] = useState<{ s: Space; root: string } | null>(null), [err, setErr] = useState('')
  const ask = (m: string, more = '', b?: unknown) => call(m, `pub/${encodeURIComponent(token)}${more}`, b, { url: base, token: '' })
  useEffect(() => { void ask('GET').then(r => { if (r.kind === 'form') return setForm(r); filesFrom(`${base}api/pub/${token}/files/`); setSpace({ s: new Space(r.id, { data: bytes(r.space), text: p => ask('GET', '/text/' + p).then(t => bytes(t.text)) }), root: r.page }) }, e => setErr(e.message)) }, [])
  return <div className="public">{err ? <div className="empty"><h1>Nothing to see here</h1><p className="muted">{err}</p></div> : form ? <Answer form={form} send={b => ask('POST', '', b)} /> : space ? <Shared space={space.s} root={space.root} /> : null}</div>
}

function Shared({ space, root }: { space: Space; root: string }) {
  const at = () => { const [, , p, k] = location.hash.split('/'), id = k || p; return id && space.snap.pages[id] ? id : root }, [id, setId] = useState(at), snap = useSnap(space), p = snap.pages[id]
  useEffect(() => { const f = () => { setId(at()); document.querySelector('.main')?.scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { document.title = p ? titleOf(p) : 'Pagebind' }, [p])
  if (!p) return <div className="empty"><h1>Nothing to see here</h1></div>
  const isDb = p.kind === 'db', db = p.kind === 'row' && p.parent ? snap.pages[p.parent] : undefined, inside = isDb ? [] : kids(snap, p.id).filter(k => !p.links?.includes(k.id)), crumbs = []
  for (let x = id; x !== root && snap.pages[x]?.parent; ) { x = snap.pages[x].parent!; crumbs.unshift(snap.pages[x]); if (crumbs.length > 20) break }
  return <main className="main"><article key={id} className={'page ' + (isDb ? 'db' : p.kind) + (p.small ? ' small-text' : '') + (p.wide ? ' full' : '')}><header className="topbar"><div className="crumbs">{crumbs.map(c => c && <span key={c.id}><a href={`#/${space.id}/${c.id}`}>{titleOf(c)}</a><i>/</i></span>)}<span>{titleOf(p)}</span></div></header>
    {!isDb && <Outline space={space} id={id} />}{p.cover && <div className="cover-box"><CoverOf value={p.cover} y={p.coverY} /><Credit c={p.credit} /></div>}
    <div className={isDb ? 'wide' : 'col'} style={p.font && { '--font': LOOKS[p.font], fontFamily: LOOKS[p.font] } as React.CSSProperties}><div className={'head' + (p.cover ? ' has-cover' : '')}>{p.icon && <span className="big-icon"><Glyph icon={p.icon} /></span>}<h1 className="title">{titleOf(p)}</h1>{p.about && <p className="db-about">{p.about}</p>}</div>
      {db && <RowProps space={space} db={{ ...db, schema: Object.fromEntries(Object.entries(db.schema).filter(([, x]) => x.type !== 'button')) }} row={p} />}
      {p.kind === 'row' && <SubItems space={space} row={p} />}
      {isDb ? <Database space={space} id={id} /> : <Suspense fallback={<div className="editor-wait" />}><Editor space={space} id={id} /></Suspense>}
      {!!inside.length && <section className="refs"><h4>Inside this page</h4>{inside.map(x => <a key={x.id} href={`#/${space.id}/${x.id}`}><Icon page={x} size={17} />{titleOf(x)}</a>)}</section>}
    </div></article></main>
}

function Answer({ form, send }: { form: FormOf; send: (b: object) => Promise<unknown> }) {
  const [v, setV] = useState<Record<string, any>>({}), [title, setTitle] = useState(''), [trap, setTrap] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''); useEffect(() => { document.title = form.title }, [form])
  const put = (id: string, x: any) => setV(o => ({ ...o, [id]: x }))
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const miss = form.fields.find(f => f.type === 'multi' && f.must && !v[f.id]?.length); if (miss) return setErr(`Please fill in “${miss.name}”.`); setBusy(true); setErr(''); try { await send({ title, props: v, website: trap }); setDone(true); setV({}); setTitle('') } catch (x: any) { setErr(x.message) } setBusy(false) }
  if (done) return <main className="form-view thanks"><Check size={30} /><h1>Thank you</h1><p>Your answer was sent.</p><button className="link" onClick={() => setDone(false)}>Send another</button></main>
  const input = (f: Field) => { const id = 'q' + f.id, all = { id, required: f.must, value: v[f.id] ?? '', onChange: (e: any) => put(f.id, e.target.value) }
    if (f.type === 'select' || f.type === 'status') return <select {...all}><option value="">{f.must ? 'Choose one…' : 'No answer'}</option>{f.options?.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
    if (f.type === 'multi') return <div role="group" aria-label={f.name} className="many">{f.options?.map(o => <label key={o.id}><input type="checkbox" className="check" checked={!!v[f.id]?.includes(o.id)} onChange={e => put(f.id, e.target.checked ? [...(v[f.id] ?? []), o.id] : v[f.id].filter((x: string) => x !== o.id))} />{o.name}</label>)}</div>
    if (f.type === 'text') return <textarea {...all} rows={2} maxLength={5000} />
    return <input {...all} type={{ number: 'number', date: f.time ? 'datetime-local' : 'date', url: 'url', email: 'email', phone: 'tel' }[f.type as 'number']} step={f.type === 'number' ? 'any' : undefined} placeholder={f.type === 'url' ? 'https://' : undefined} /> }
  return <main><form className="form-view" onSubmit={submit}><div className="form-top"><h1><Glyph icon={form.icon} /> {form.title}</h1></div>{form.intro && <p className="intro">{form.intro}</p>}
    <label className="field">Name<input required maxLength={300} value={title} onChange={e => setTitle(e.target.value)} /></label>
    {form.fields.map(f => f.type === 'checkbox' ? <label key={f.id} className="yes"><input type="checkbox" className="check" checked={!!v[f.id]} onChange={e => put(f.id, e.target.checked)} />{f.name}</label> : <div key={f.id} className="field"><label htmlFor={f.type === 'multi' ? undefined : 'q' + f.id}>{f.name}{f.must && <span className="muted"> Required</span>}</label>{input(f)}</div>)}
    <label className="trap" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
    {err && <p className="error" role="alert">{err}</p>}<button className="btn" disabled={busy}><Send size={16} />{busy ? 'Sending…' : 'Send'}</button></form></main>
}
