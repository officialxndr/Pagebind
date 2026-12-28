import { Avatar } from './cells'
import { smallPicture } from './picture'
import { EmojiPicker } from './emoji'
import { Assistants } from './assistants'
import { PublicLinks } from './share'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownUp, Bell, Check, ChevronLeft, Download, Info, Keyboard, KeyRound, Layers, Search, SlidersHorizontal, Laptop, Lock, LockOpen, Palette, Plug, RefreshCw, Server, Smartphone, Smile, Trash2, Upload, UserRound, Users, X } from 'lucide-react'
import { ApiError, call, config, deviceName, inDesktop, inPanel, isOpenLine, setConfig, useConfig, type Me, type Role } from './config'
import { become, colorFor, connect, disconnect, PEOPLE, setFace, setName, spaces, unsent, useSnap, useStatus, wipe, type Space } from './space'
import { ACCENTS, FONTS, setLook, SHADES, shadeOf, useLook } from './appearance'
import { Dialog, Menu, TextField, toast } from './ui'
import { KeyForm, saveKey, unsplashReady } from './covers'
import { About, Data, General, Keys, Notifications } from './Preferences'
import { SpacesTab } from './Spaces'

export const STATUS = { local: 'Only on this device', connecting: 'Connecting…', online: 'Synced', offline: 'Working offline', signedout: 'Signed out of server' }
const when = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'Just now' : m < 60 ? `${m} minutes ago` : m < 1440 ? `${Math.round(m / 60)} hours ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) }

type Part = [key: string, name: string, icon: typeof Palette, /** Other words someone may look for. */ words: string, needsServer?: true]
const PARTS: [string, Part[]][] = [
  ['You', [['me', 'Profile', UserRound, 'picture photo avatar emoji name colour cursor'], ['account', 'Account', KeyRound, 'password sign out devices sessions log out', true]]],
  ['This device', [['general', 'General', SlidersHorizontal, 'start open week monday sunday clock time 12 24 hour spelling preview outline sidebar movement animation new pages width font'], ['look', 'Appearance', Palette, 'theme dark light black background accent colour font text size'], ['news', 'Notifications', Bell, 'comments mentions reminders inbox alerts'], ['keys', 'Shortcuts', Keyboard, 'keyboard keys']]],
  ['Workspace', [['spaces', 'Spaces', Layers, 'delete leave space colour icon name rename new bring back'], ['people', 'People', Users, 'share members roles invite accounts public links', true], ['data', 'Import and export', ArrowDownUp, 'notion obsidian markdown csv zip download storage']]],
  ['Server', [['sync', 'Sync', RefreshCw, 'server connect disconnect install encrypted https'], ['links', 'Connections', Plug, 'unsplash ai assistant mcp key claude'], ['backups', 'Backups', Server, 'restore download save', true]]],
  ['', [['about', 'About', Info, 'version licence source github help problem']]],
]
export function Settings({ onClose, space, tab: first = 'look', bring }: { onClose: () => void; space: Space; tab?: string; bring: (l: File[]) => void }) {
  const [tab, setTab] = useState(first === 'all' ? 'look' : first), [listing, setListing] = useState(first === 'all'), [q, setQ] = useState(''), hasServer = !!useConfig().server, words = q.toLowerCase().split(/\s+/).filter(Boolean), pane = useRef<HTMLDivElement>(null)
  const parts = PARTS.map(([g, l]) => [g, l.filter(p => (hasServer || !p[4]) && words.every(w => `${p[1]} ${p[3]}`.toLowerCase().includes(w)))] as [string, Part[]]).filter(g => g[1].length), show = (k: string) => { setTab(k); setListing(false); pane.current?.scrollTo(0, 0) }
  useEffect(() => void document.querySelector('.settings nav [aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }), [tab])
  return <Dialog onClose={onClose} className={'settings' + (listing ? ' listing' : '')} label="Settings"><button className="close" aria-label="Close settings" onClick={onClose}><X size={20} /></button><button className="set-back phone-only" onClick={() => setListing(true)}><ChevronLeft size={22} />Settings</button><nav><h2>Settings</h2><label className="set-find"><Search size={16} /><input type="search" aria-label="Find a setting" placeholder="Find a setting" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && parts[0]) show(parts[0][1][0][0]); if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ('') } }} /></label>
    {parts.map(([g, l]) => <div key={g} role="group" aria-label={g || 'More'}>{g && <h4>{g}</h4>}{l.map(([k, n, I]) => <button key={k} aria-current={tab === k} onClick={() => show(k)}><I size={18} />{n}</button>)}</div>)}{!parts.length && <p className="muted pad small">Nothing here has that name.</p>}</nav>
    <div className="pane" ref={pane}>{tab === 'me' ? <Profile /> : tab === 'look' ? <Look space={space} /> : tab === 'sync' ? <Sync /> : tab === 'links' ? <Connections /> : tab === 'people' ? <People space={space} /> : tab === 'backups' ? <Backups /> : tab === 'general' ? <General /> : tab === 'news' ? <Notifications /> : tab === 'keys' ? <Keys /> : tab === 'spaces' ? <SpacesTab space={space} /> : tab === 'data' ? <Data space={space} bring={l => { onClose(); bring(l) }} /> : tab === 'about' ? <About /> : <Account />}</div></Dialog>
}

function Profile() {
  const c = useConfig(), file = useRef<HTMLInputElement>(null), color = c.face?.color ?? colorFor(c.me?.id ?? ''), face = c.face?.face ?? ''
  const take = (f?: File | null) => f && attempt(async () => setFace({ face: await smallPicture(f) }))
  return <><h1>Profile</h1><p className="muted">Shown next to your comments and wherever you are named, on all your devices and to people you share a space with.</p>
    <div className="profile" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void take(e.dataTransfer.files[0]) }}><Avatar big p={{ name: c.me?.name ?? '?', color, face }} /><div className="row-btns"><button className="btn" onClick={() => file.current?.click()}><Upload size={16} />Upload a picture</button>
      <Menu className="btn plain" width={328} label={<><Smile size={16} />Use an emoji</>}>{close => <EmojiPicker pick={e => { setFace({ face: e }); close() }} />}</Menu>{face && <button className="btn plain" onClick={() => setFace({ face: '' })}><Trash2 size={16} />Remove</button>}</div></div>
    <input ref={file} type="file" hidden accept="image/*" aria-label="Profile picture" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void take(f) }} />
    <label className="field">Your name<TextField aria-label="Your name" maxLength={80} value={c.me?.name ?? ''} onSave={v => v.trim() && v.trim() !== c.me?.name && void attempt(() => setName(v))} /></label>
    <h3>Colour</h3><p className="muted">Behind your initial or emoji, and for your cursor when you write together.</p><div className="accents">{PEOPLE.map((p, i) => <button key={p} aria-label={`Colour ${i + 1}`} aria-pressed={p === color} style={{ background: p }} onClick={() => setFace({ color: p })}>{p === color && <Check size={18} />}</button>)}</div></>
}

function Look({ space }: { space: Space }) {
  const l = useLook(), c = useConfig(), snap = useSnap(space)
  useEffect(() => { FONTS.forEach(f => void f.load?.()) }, []) // so each name shows in its own font
  return <><h1>Appearance</h1><p className="muted">Saved on this device, so your phone and PC can look different.</p>
    <h3>Background</h3><div className="shades" role="group" aria-label="Background">{SHADES.map(s => <button key={s.id} aria-pressed={shadeOf(l).id === s.id} onClick={() => setLook({ ...(s.dark ? { night: s.id } : { light: s.id }), theme: s.dark ? 'dark' : 'light' })}><span data-theme={s.dark ? 'dark' : 'light'} style={{ background: s.bg }}><i style={{ background: s.side }} /><b /><b /><em /></span>{s.name}</button>)}</div>
    <label className="switch-line"><input type="checkbox" className="check" checked={l.theme === 'system'} onChange={e => setLook({ theme: e.target.checked ? 'system' : shadeOf(l).dark ? 'dark' : 'light' })} /><span>Match my device<small>{l.theme === 'system' ? `${SHADES.find(s => s.id === (l.light ?? 'white'))!.name} by day and ${SHADES.find(s => s.id === (l.night ?? 'slate'))!.name.toLowerCase()} when your device goes dark.` : `Goes between ${SHADES.find(s => s.id === (l.light ?? 'white'))!.name.toLowerCase()} and ${SHADES.find(s => s.id === (l.night ?? 'slate'))!.name.toLowerCase()}, the last light and dark ones you picked, along with your device.`}</small></span></label>
    <h3>Accent colour</h3>{snap.color && !c.prefs?.plain && <p className="muted">“{snap.name}” has its own colour, which shows in its place while you are there. You can change that under Spaces.</p>}<div className="accents">{ACCENTS.map(([n, c]) => <button key={c} aria-label={n} title={n} aria-pressed={l.accent === c} style={{ background: c }} onClick={() => setLook({ accent: c })}>{l.accent === c && <Check size={18} />}</button>)}<label className="custom" aria-label="Choose any colour" title="Choose any colour" style={{ background: ACCENTS.some(a => a[1] === l.accent) ? undefined : l.accent }}><input type="color" value={l.accent} onChange={e => setLook({ accent: e.target.value })} /></label></div>
    <h3>Text size</h3><div className="choices">{([[15, 'Small'], [16, 'Normal'], [18, 'Large'], [20, 'Larger']] as const).map(([s, n]) => <button key={s} aria-pressed={l.size === s} onClick={() => setLook({ size: s })}>{n}</button>)}</div>
    <h3>Font</h3>{[...new Set(FONTS.map(f => f.kind))].map(k => <div key={k}><h4>{k}</h4><div className="fonts">{FONTS.filter(f => f.kind === k).map(f => <button key={f.id} aria-pressed={l.font === f.id} style={{ fontFamily: `${f.stack}, sans-serif` }} onClick={() => setLook({ font: f.id })}><b>{f.name}</b><span>The quick brown fox</span></button>)}</div></div>)}</>
}

export function Form({ fields, button, run }: { fields: [string, string, object?][]; button: string; run: (v: Record<string, string>) => Promise<unknown> }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  return <form className="form" onSubmit={async e => { e.preventDefault(); const f = e.currentTarget; setErr(''); setBusy(true); try { await run(Object.fromEntries(new FormData(f)) as any); f.reset() } catch (x: any) { setErr(x.message) } finally { setBusy(false) } }}>
    {fields.map(([n, l, p]) => <label key={n} className="field">{l}<input id={'f-' + n} name={n} required {...p} /></label>)}{err && <p className="error" role="alert">{err}</p>}<button className="btn" disabled={busy}>{busy ? 'One moment…' : button}</button></form>
}
const LOGIN = { autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, maxLength: 40 }
/** The addresses to try. Without http or https in front, the encrypted one comes first. */
const addresses = (s: string) => { const u = s.trim(); try { return (/^https?:\/\//i.test(u) ? [u] : ['https://' + u, 'http://' + u]).map(x => new URL(x).href.replace(/[?#].*$/, '').replace(/\/?$/, '/')) } catch { throw new Error('That address does not look right. Try something like 192.168.1.20:8420.') } }

/** Sign in to a server, or set one up if nobody has yet. */
export function SignIn({ url: fixed, done }: { url?: string; done?: () => void }) {
  const [url, setUrl] = useState(fixed ?? ''), [fresh, setFresh] = useState<boolean | null>(null), [err, setErr] = useState(''), [open, setOpen] = useState('')
  const look = useCallback(async (u: string, sure = false) => { const i = await call('GET', 'info', undefined, { url: u, token: '' }); if (i.app !== 'homeleaf') throw new Error('There is no Pagebind server at that address.'); if (!sure && isOpenLine(u)) return setOpen(u); setUrl(u); setFresh(i.setup) }, [])
  const seek = async (l: string[]) => { let last: any; for (const u of l) try { return await look(u) } catch (e) { last = e } throw last }
  useEffect(() => { if (fixed) look(fixed, true).catch(e => setErr(e.message)) }, [fixed, look])
  if (open && fresh === null) return <><div className="warn"><b>This connection is not encrypted.</b> Others on the same network could read your password and pages. That may be fine on your own home network, or through a VPN such as Tailscale. For anything else, set up https on the server first. The setup guide explains how.</div><div className="row-btns"><button className="btn" onClick={() => void look(open, true).catch(e => { setOpen(''); setErr(e.message) })}>Connect anyway</button><button className="btn plain" onClick={() => setOpen('')}>Use another address</button></div></>
  if (fresh === null) return fixed ? <p className={err ? 'error' : 'muted'}>{err || 'Connecting…'}</p> : <Form button="Continue" fields={[['url', 'Server address', { placeholder: '192.168.1.20:8420', inputMode: 'url', autoCapitalize: 'none', defaultValue: config.server?.url }]]} run={v => seek(addresses(v.url))} />
  return <>{fixed && isOpenLine(url) && <p className="warn">This connection is not encrypted. Others on the same network could read your password and pages.</p>}{fresh && <p>This server is new. Create the first account, which will be its admin.</p>}<Form key={String(fresh)} button={fresh ? 'Create account' : 'Sign in'} fields={[...(fresh ? [['name', 'Your name', { autoComplete: 'name', maxLength: 80, defaultValue: config.me?.name }] as [string, string, object]] : []), ['login', 'Username', LOGIN], ['password', fresh ? 'Password, at least 8 characters' : 'Password', { type: 'password', minLength: fresh ? 8 : 1, autoComplete: fresh ? 'new-password' : 'current-password' }]]}
    run={async v => {
      const r = await call<{ token: string; user: Me }>('POST', fresh ? 'setup' : 'login', { ...v, device: deviceName() }, { url, token: '' })
      // A different person on a shared browser must not inherit the last person's copy.
      if (config.hosted && config.me?.login && config.me.login !== r.user.login) { await wipe(); setConfig({ hosted: true, spaces: [], face: undefined }) }
      const alone = config.me && !config.me.login ? config.me.id : ''
      setConfig({ me: r.user, server: { url, token: r.token } }); if (alone) { become(alone, r.user.id); for (const s of spaces.values()) s.introduce() } await connect(); done?.()
    }} /></>
}

function Sync() {
  const c = useConfig(), status = useStatus(), [n, setN] = useState(0), [insecure] = useState(() => !inDesktop && !window.isSecureContext)
  useEffect(() => { const t = setInterval(() => setN(unsent()), 700); setN(unsent()); return () => clearInterval(t) }, [])
  return <><h1>Sync</h1>{c.server ? <>
    <div className="panel"><Server size={22} /><div><b>{STATUS[status]}{status === 'online' && n > 0 ? `, sending ${n} ${n === 1 ? 'page' : 'pages'}` : ''}</b><span className="muted">{c.server.url}</span></div></div>
    <p className={isOpenLine(c.server.url) ? 'warn' : 'safe'}>{isOpenLine(c.server.url) ? <><LockOpen size={16} /><span><b>Not encrypted.</b> Others on the same network could read what is sent. Set up https on the server to protect it. The setup guide explains how.</span></> : <><Lock size={16} /><span>{/^https/i.test(c.server.url) ? 'Encrypted. Nobody in between can read what is sent.' : 'The server is on this device, so nothing crosses the network.'}</span></>}</p>
    {status === 'signedout' && <><h3>Sign in again</h3><p className="muted">Your pages are still on this device.</p><SignIn url={c.server.url} /></>}
    {!inDesktop && <><h3>Install on this device</h3>{inPanel ? <p>You are using Pagebind inside Home Assistant. To install it as its own app, open the server’s own address in your browser, with port 8420 at the end.</p> : insecure ? <p>Your browser only installs apps from a secure (https) address, and this one is plain http. The setup guide explains how to turn on https.</p> : <p>Open your browser’s menu and choose <b>Install app</b> or <b>Add to Home Screen</b>. It then opens like any other app, and works offline.</p>}</>}
    {!c.hosted && <><h3>Stop syncing</h3><p className="muted">Everything stays on this device. Changes no longer reach your other devices.</p><button className="btn plain" onClick={() => { if (config.server) void call('GET', 'me').then(r => call('DELETE', 'sessions/' + r.session)).catch(() => {}); disconnect(); setConfig({ server: null }); void connect() }}>Disconnect from server</button></>}
  </> : <><p>Your workspace is stored only on this device. Connect to your own Pagebind server to back it up and use it on other devices.</p><h3>Connect to a server</h3><SignIn done={() => toast('Connected. Your pages are syncing.')} /></>}</>
}

function Connections() {
  const c = useConfig(), [u, setU] = useState<{ ready: boolean; fixed: boolean } | null>(null), [err, setErr] = useState(''), load = useCallback(() => unsplashReady().then(x => { setU(x); setErr('') }, e => setErr(e.message)), [])
  useEffect(() => void load(), [load])
  return <><h1>Connections</h1><h3>Unsplash</h3><p>Search free photos for page covers without leaving Pagebind.</p>{err ? <p className="error">{err}</p> : u?.ready ? <><p className="muted">{u.fixed ? 'Connected. The access key is set where the server is installed.' : c.server ? 'Connected for everyone on this server. The access key is kept on the server.' : 'Connected on this device.'}</p>{!u.fixed && (!c.server || c.me?.admin) && <button className="btn plain" onClick={() => attempt(async () => { await saveKey(''); await load() })}>Disconnect Unsplash</button>}</> : u && <KeyForm done={() => { void load(); toast('Unsplash is connected.') }} />}<Assistants /></>
}

function useLoad<T>(path: string) {
  const [v, setV] = useState<T | null>(null), [err, setErr] = useState('')
  const load = useCallback(() => call<T>('GET', path).then(x => { setV(x); setErr('') }, e => setErr(e instanceof ApiError ? e.message : String(e))), [path])
  useEffect(() => void load(), [load])
  return { v, err, load }
}
const attempt = async (f: () => Promise<unknown>) => { try { await f() } catch (e: any) { toast(e.message) } }

function People({ space }: { space: Space }) {
  const me = useConfig().me, snap = useSnap(space), users = useLoad<Me[]>('users'), members = useLoad<(Me & { role: Role })[]>(`spaces/${space.id}/members`)
  const owner = members.v?.find(m => m.id === me?.id)?.role === 'owner', others = users.v?.filter(u => !members.v?.some(m => m.id === u.id)) ?? []
  const put = (user: string, role: string) => attempt(async () => { await call('POST', `spaces/${space.id}/members`, { user, role }); await members.load() })
  return <><h1>People</h1>{(users.err || members.err) && <p className="error">{users.err || members.err}</p>}
    <h3>Who can use “{snap.name}”</h3><div className="rows">{members.v?.map(m => <div key={m.id}><Avatar p={snap.people[m.id] ?? { name: m.name, color: colorFor(m.id) }} /><b>{m.name}{m.id === me?.id && ' (you)'}</b>{owner && m.id !== me?.id ? <><select aria-label={`Role of ${m.name}`} value={m.role} onChange={e => put(m.id, e.target.value)}><option value="owner">Owner</option><option value="editor">Can edit</option><option value="viewer">Can view</option></select><button className="link" onClick={() => attempt(async () => { await call('DELETE', `spaces/${space.id}/members/${m.id}`); await members.load() })}>Remove</button></> : <span className="muted">{{ owner: 'Owner', editor: 'Can edit', viewer: 'Can view' }[m.role]}</span>}</div>)}</div>
    {owner && !!others.length && <label className="field">Share this space with<select value="" onChange={e => put(e.target.value, 'editor')}><option value="">Choose a person…</option>{others.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
    {!space.readOnly && <PublicLinks space={space} />}
    {me?.admin && <><h3>Accounts on this server</h3><div className="rows">{users.v?.map(u => <div key={u.id}><UserRound size={18} /><b>{u.name}</b><span className="muted">{u.login}{u.admin && ', admin'}</span>{u.id !== me.id && <button className="link" onClick={() => confirm(`Remove ${u.name}’s account? They lose access straight away. Pages in shared spaces stay.`) && attempt(async () => { await call('DELETE', 'users/' + u.id); await users.load(); await members.load() })}>Remove</button>}</div>)}</div>
      <h3>Add a person</h3><p className="muted">They get their own private space. Share this one with them above.</p><Form button="Add person" fields={[['name', 'Name', { maxLength: 80, autoComplete: 'off' }], ['login', 'Username', { ...LOGIN, autoComplete: 'off' }], ['password', 'Starting password, at least 8 characters', { type: 'password', minLength: 8, autoComplete: 'new-password' }]]} run={async v => { await call('POST', 'users', v); await users.load(); toast(`${v.name} can now sign in.`) }} /></>}</>
}
function Backups() {
  const b = useLoad<{ hour: number; list: { name: string; size: number; at: number }[] }>('backups')
  if (b.err) return <><h1>Backups</h1><p className="error">{b.err}</p></>
  return <><h1>Backups</h1><p>The server saves everything each night at {String(b.v?.hour ?? 3).padStart(2, '0')}:00 and keeps the last 30. Download one now and then, so a copy lives somewhere else too.</p>
    <button className="btn" onClick={() => attempt(async () => { await call('POST', 'backups'); await b.load(); toast('Backup saved.') })}>Back up now</button>
    <div className="rows">{b.v?.list.map(x => <div key={x.name}><Server size={18} /><b>{new Date(x.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</b><span className="muted">{x.size < 1e6 ? `${Math.ceil(x.size / 1e3)} KB` : `${(x.size / 1e6).toFixed(1)} MB`}</span><button className="link" onClick={() => attempt(async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(await call<Blob>('GET', 'backups/' + x.name)); a.download = x.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000) })}><Download size={16} />Download</button></div>)}{b.v && !b.v.list.length && <p className="muted pad">No backups yet.</p>}</div></>
}
function Account() {
  const c = useConfig(), me = useLoad<{ session: string; sessions: { id: string; device: string; seen: number }[] }>('me')
  return <><h1>Account</h1><p>Signed in as <b>{c.me?.name}</b> ({c.me?.login}).</p>{me.err && <p className="error">{me.err}</p>}
    <h3>Signed-in devices</h3><div className="rows">{me.v?.sessions.map(s => <div key={s.id}>{/iPhone|Android/.test(s.device) ? <Smartphone size={18} /> : <Laptop size={18} />}<b>{s.device}</b><span className="muted">{s.id === me.v!.session ? 'This device' : when(s.seen)}</span>{s.id !== me.v!.session && <button className="link" onClick={() => attempt(async () => { await call('DELETE', 'sessions/' + s.id); await me.load() })}>Sign out</button>}</div>)}</div>
    <h3>Change password</h3><Form button="Change password" fields={[['current', 'Current password', { type: 'password', autoComplete: 'current-password' }], ['password', 'New password, at least 8 characters', { type: 'password', minLength: 8, autoComplete: 'new-password' }]]} run={async v => { await call('POST', 'password', v); await me.load(); toast('Password changed. Other devices were signed out, and keys for AI assistants removed.') }} />
    {c.hosted && <><h3>Sign out</h3><p className="muted">This also removes the offline copy from this browser.</p><button className="btn plain" onClick={() => attempt(async () => { const n = unsent(); if (n && !confirm(`${n} ${n === 1 ? 'page has' : 'pages have'} changes the server does not have yet. Signing out deletes them. Sign out anyway?`)) return; if (me.v) await call('DELETE', 'sessions/' + me.v.session).catch(() => {}); await wipe(); location.hash = ''; location.reload() })}>Sign out</button></>}</>
}
export const SpaceName = ({ space }: { space: Space }) => { const s = useSnap(space); return <TextField className="space-name" aria-label="Space name" disabled={space.readOnly} value={s.name} onSave={v => v.trim() && space.rename(v.trim())} /> }
export { spaces }
