import { useEffect, useRef, useState } from 'react'
import { Search, Trash2, Upload } from 'lucide-react'
import { call, config, setConfig, useConfig } from './config'
import { addFile, fileUrl, type Page, type Space } from './space'
import { Cover, COVERS, toast } from './ui'

const UTM = '?utm_source=pagebind&utm_medium=referral'
const isLink = (v: string) => /^https:\/\//.test(v)
export const isUnsplash = (v: string) => v.startsWith('https://images.unsplash.com/')

/** Any kind of cover: a built-in picture, an uploaded file or a link. */
export function CoverOf({ value, small, y }: { value: string; small?: boolean; y?: number }) {
  const [url, setUrl] = useState(isLink(value) ? value : ''), [bad, setBad] = useState(false)
  useEffect(() => {
    let on = true; setBad(false)
    if (isLink(value)) setUrl(small && isUnsplash(value) ? value.replace(/([?&])w=\d+/, '$1w=500') : value)
    else if (value.startsWith('hl-file:')) { setUrl(''); fileUrl(value).then(u => on && setUrl(u), () => on && setBad(true)) }
    return () => { on = false }
  }, [value, small])
  if (!isLink(value) && !value.startsWith('hl-file:')) return <Cover kind={value} />
  if (bad) return <div className="cover missing">{small ? '' : 'This picture could not be loaded.'}</div>
  return url ? <img className="cover" style={y === undefined ? undefined : { objectPosition: `center ${y}%` }} src={url} alt="" loading={small ? 'lazy' : undefined} draggable={false} crossOrigin={isUnsplash(url) ? 'anonymous' : undefined} onError={() => setBad(true)} /> : null
}
/** A cover with a button to choose the part that shows: drag it up or down, then save or cancel. */
export function MoveCover({ space, page: p }: { space: Space; page: Page }) {
  const box = useRef<HTMLDivElement>(null), start = useRef<HTMLButtonElement>(null), [y, setY] = useState<number | null>(null), [held, setHeld] = useState(false), [can, setCan] = useState(false), on = y !== null, at = y ?? p.coverY ?? 50
  /** How much taller the picture is than the space it has. */
  const room = () => { const i = box.current?.querySelector('img'); return i?.naturalWidth ? Math.max(i.clientWidth / i.naturalWidth, i.clientHeight / i.naturalHeight) * i.naturalHeight - i.clientHeight : 0 }
  const look = () => setCan(room() > 4), fit = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10
  const done = (keep: boolean) => { if (keep) space.set(p.id, { coverY: at === 50 ? undefined : at }); setY(null); setTimeout(() => start.current?.focus({ preventScroll: true })) }
  useEffect(() => { const o = new ResizeObserver(look); o.observe(box.current!); setY(null); look(); return () => o.disconnect() }, [p.cover])
  useEffect(() => { if (on) box.current?.focus({ preventScroll: true }) }, [on])
  const down = (e: React.PointerEvent) => {
    if (!on || e.button || (e.target as Element).closest('a,button')) return
    const el = box.current!, from = at, top = e.clientY, r = room(); if (r <= 0) return; el.setPointerCapture(e.pointerId); setHeld(true)
    const move = (e: PointerEvent) => setY(fit(from - (e.clientY - top) / r * 100)), end = () => { el.removeEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel']) el.removeEventListener(k, end); setHeld(false) }
    el.addEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, end)
  }
  const keys = (e: React.KeyboardEvent) => { const d = e.key === 'ArrowUp' ? -4 : e.key === 'ArrowDown' ? 4 : 0; if (e.key === 'Escape') { e.preventDefault(); done(false) } else if (e.target !== e.currentTarget) return; else if (e.key === 'Enter') { e.preventDefault(); done(true) } else if (d) { e.preventDefault(); setY(fit(at + d)) } }
  return <div ref={box} className={'cover-box' + (on ? ' moving' : '') + (held ? ' held' : '')} onLoadCapture={look} onPointerDown={down} {...(on && { role: 'slider', tabIndex: 0, 'aria-label': 'Position of the cover', 'aria-orientation': 'vertical' as const, 'aria-valuenow': Math.round(at), 'aria-valuemin': 0, 'aria-valuemax': 100, onKeyDown: keys })}>
    <CoverOf value={p.cover} y={at === 50 ? undefined : at} />{on ? <><span className="cover-tip" aria-hidden="true">Drag the picture up or down</span><span className="cover-acts"><button onClick={() => done(false)}>Cancel</button><button className="save" onClick={() => done(true)}>Save position</button></span></> : can && <span className="cover-acts idle"><button ref={start} onClick={() => setY(at)}>Reposition cover</button></span>}<Credit c={p.credit} /></div>
}
export const Credit = ({ c }: { c?: Page['credit'] }) => c ? <p className="credit">Photo by <a href={c.url + UTM} target="_blank" rel="noreferrer">{c.name}</a> on <a href={'https://unsplash.com/' + UTM} target="_blank" rel="noreferrer">Unsplash</a></p> : null

interface Photo { id: string; alt_description: string | null; color: string | null; urls: { raw: string; small: string }; user: { name: string; links: { html: string } } }
/** With a server, it holds the key and asks for us. Without one, the key is kept on this device. */
const direct = async (path: string, key = config.unsplash) => {
  let r: Response
  try { r = await fetch('https://api.unsplash.com/' + path, { headers: { authorization: 'Client-ID ' + key } }) } catch { throw new Error('Could not reach Unsplash. Check your connection.') }
  if (r.status === 401) throw new Error('Unsplash did not accept that access key.')
  if (r.status === 403 || r.status === 429) throw new Error('You have used this hour’s Unsplash searches. Try again later.')
  if (!r.ok) throw new Error('Unsplash could not answer that.')
  return r.json()
}
const search = async (q: string, page: number): Promise<Photo[]> => {
  const r = config.server ? await call('POST', 'unsplash/search', { q, page }) : await direct(q ? `search/photos?per_page=24&orientation=landscape&content_filter=high&page=${page}&query=${encodeURIComponent(q)}` : `photos?per_page=24&page=${page}`)
  return Array.isArray(r) ? r : r.results
}
export async function saveKey(key: string) {
  key = key.trim()
  if (config.server) await call('PUT', 'unsplash', { key })
  else { if (key) await direct('photos?per_page=1', key); setConfig({ unsplash: key || undefined }) }
}
export const unsplashReady = async () => config.server ? (await call<{ ready: boolean; fixed: boolean }>('GET', 'unsplash')) : { ready: !!config.unsplash, fixed: false }

export function KeyForm({ done }: { done: () => void }) {
  const c = useConfig(), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  if (c.server && !c.me?.admin) return <p className="pad">Unsplash is not set up on this server yet. Ask its admin to add an access key under Settings, Connections.</p>
  return <form className="key-form" onSubmit={async e => { e.preventDefault(); const k = String(new FormData(e.currentTarget).get('key')); setBusy(true); setErr(''); try { await saveKey(k); done() } catch (x: any) { setErr(x.message) } finally { setBusy(false) } }}>
    <p>Unsplash asks each person or server to use its own free access key.</p>
    <ol><li>Sign in at <a href="https://unsplash.com/oauth/applications" target="_blank" rel="noreferrer">unsplash.com/oauth/applications</a>.</li><li>Choose New Application, and give it any name.</li><li>Copy the Access Key and paste it here.</li></ol>
    <label className="field">Access key<input name="key" required autoComplete="off" spellCheck={false} /></label>{err && <p className="error" role="alert">{err}</p>}<button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Connect Unsplash'}</button></form>
}

function Unsplash({ pick }: { pick: (p: Partial<Page>) => void }) {
  const [ready, setReady] = useState<boolean | null>(null), [q, setQ] = useState(''), [asked, setAsked] = useState(''), [list, setList] = useState<Photo[]>([]), [page, setPage] = useState(1), [state, setState] = useState<'busy' | 'more' | 'end' | string>('busy'), turn = useRef(0)
  const check = () => unsplashReady().then(r => setReady(r.ready), e => { setReady(true); setState(e.message) })
  useEffect(() => void check(), [])
  const load = async (text: string, n: number) => {
    const t = ++turn.current; setAsked(text); setPage(n); setState('busy')
    try { const got = await search(text, n); if (t !== turn.current) return; setList(l => { const old = n > 1 ? l : []; return [...old, ...got.filter(g => !old.some(o => o.id === g.id))] }); setState(got.length < 24 ? 'end' : 'more') }
    catch (e: any) { if (t === turn.current) setState(e.message) }
  }
  useEffect(() => { if (ready) void load('', 1) }, [ready])
  if (ready === null) return <p className="muted pad">Loading…</p>
  if (!ready) return <KeyForm done={check} />
  const choose = (p: Photo) => {
    const u = new URL(p.urls.raw); for (const [k, v] of Object.entries({ w: '1800', q: '80', fm: 'jpg', fit: 'max' })) u.searchParams.set(k, v)
    pick({ cover: u.href, credit: { name: p.user.name, url: p.user.links.html } })
    void (config.server ? call('POST', 'unsplash/used/' + p.id) : direct(`photos/${p.id}/download`)).catch(() => {})
  }
  return <><form className="cover-find" onSubmit={e => { e.preventDefault(); void load(q.trim(), 1) }}><Search size={16} /><input aria-label="Search Unsplash" placeholder="Search for a photo, then press Enter" value={q} onChange={e => setQ(e.target.value)} /><button className="btn">Search</button></form>
    <div className="photos">{list.map(p => <figure key={p.id}><button aria-label={`Use photo: ${p.alt_description ?? 'untitled'}, by ${p.user.name}`} style={{ background: p.color ?? undefined }} onClick={() => choose(p)}><img src={p.urls.small} alt="" loading="lazy" /></button><figcaption><a href={p.user.links.html + UTM} target="_blank" rel="noreferrer">{p.user.name}</a></figcaption></figure>)}</div>
    {state === 'busy' ? <p className="muted pad">Loading photos…</p> : state === 'more' ? <button className="item" onClick={() => load(asked, page + 1)}>Show more photos</button> : state === 'end' ? !list.length && <p className="muted pad">No photos match “{asked}”.</p> : <p className="error" role="alert">{state}</p>}</>
}

function LinkTab({ pick }: { pick: (p: Partial<Page>) => void }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  return <form className="key-form" onSubmit={e => {
    e.preventDefault(); const u = String(new FormData(e.currentTarget).get('url')).trim(); setErr('')
    if (!URL.canParse(u) || !isLink(u)) return setErr('Paste a full address that starts with https://')
    setBusy(true); const img = new Image(); img.onload = () => pick({ cover: u, credit: undefined }); img.onerror = () => { setBusy(false); setErr('No picture could be loaded from that address. It must link to the picture itself, not to a page showing it.') }; img.referrerPolicy = 'no-referrer'; img.src = u
  }}><label className="field">Picture address<input name="url" type="text" inputMode="url" placeholder="https://" autoComplete="off" required /></label>{err && <p className="error" role="alert">{err}</p>}<button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Use this picture'}</button><p className="muted">The picture stays on its own website, so it needs a connection and disappears if that site removes it.</p></form>
}

const TABS = ['Gallery', 'Unsplash', 'Upload', 'Link'] as const
export function CoverPicker({ space, page, close }: { space: Space; page: Page; close: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Gallery'), [over, setOver] = useState(false), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null)
  const pick = (p: Partial<Page>) => { space.set(page.id, { credit: undefined, coverY: undefined, ...p }); close() }
  const upload = async (f?: File | null) => { if (!f) return; if (!f.type.startsWith('image/')) return toast('Choose a picture file.'); setBusy(true); try { pick({ cover: await addFile(space.id, f) }) } catch (x: any) { toast(x.message); setBusy(false) } }
  return <div className="cover-pick"><div className="tabs" role="group" aria-label="Where the cover comes from">{TABS.map(t => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}{page.cover && <button className="end" onClick={() => pick({ cover: '' })}><Trash2 size={15} />Remove</button>}</div>
    {tab === 'Gallery' ? <div className="covers">{COVERS.map(k => <button key={k} aria-label={`Cover: ${k}`} onClick={() => pick({ cover: k })}><Cover kind={k} /></button>)}</div>
      : tab === 'Unsplash' ? <Unsplash pick={pick} /> : tab === 'Link' ? <LinkTab pick={pick} />
      : <><button className={'dropzone' + (over ? ' over' : '')} disabled={busy} onClick={() => file.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files[0]) }}><Upload size={22} /><b>{busy ? 'Adding…' : 'Choose a picture'}</b><span className="muted">or drop or paste one here, up to 25 MB</span></button>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} /><PasteImage run={upload} /></>}</div>
}
function PasteImage({ run }: { run: (f: File) => void }) {
  const r = useRef(run); r.current = run
  useEffect(() => { const f = (e: ClipboardEvent) => { const x = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/')); if (x) { e.preventDefault(); r.current(x) } }; addEventListener('paste', f); return () => removeEventListener('paste', f) }, [])
  return null
}
