// The parts of the settings about how the app behaves on this device.
import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, BellRing, Download, FileUp, RefreshCw } from 'lucide-react'
import { call, inApp, inDesktop, inPhone, inPanel, setPrefs, useConfig, type Prefs } from './config'
import { takeOut } from './exchange'
import { KEYS } from './page'
import { useSnap, type Space } from './space'
import { toast } from './ui'
import { get, look, useUpdate } from './update'

const Pick = <T extends string | number | undefined>({ name, now, list, set }: { name: string; now: T; list: [T, string][]; set: (v: T) => void }) => <div className="choices" role="group" aria-label={name}>{list.map(([v, n]) => <button key={n} aria-pressed={now === v} onClick={() => set(v)}>{n}</button>)}</div>
const Switch = ({ on, set, name, about, off }: { on: boolean; set: (v: boolean) => void; name: string; about?: string; off?: boolean }) => <label className="switch-line"><input type="checkbox" className="check" checked={on} disabled={off} onChange={e => set(e.target.checked)} /><span>{name}{about && <small>{about}</small>}</span></label>

/** The buttons of the sidebar that can be left out. */
export const SIDE: [string, string][] = [['calendar', 'Calendar'], ['inbox', 'Inbox'], ['today', 'Today'], ['stars', 'Favourites'], ['graph', 'Graph'], ['templates', 'Templates']]
export function General() {
  const c = useConfig(), p: Prefs = c.prefs ?? {}, hide = p.hide ?? [], local = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ? '12' : '24'
  return <><h1>General</h1><p className="muted">Saved on this device.</p>
    <h3>When the app opens</h3><Pick name="When the app opens" now={p.start} list={[[undefined, 'Where I left off'], ['home', 'Home'], ['calendar', 'Calendar'], ['today', 'Today’s journal']]} set={v => setPrefs({ start: v })} />
    <h3>Dates and times</h3><h4>Weeks begin on</h4><Pick name="Weeks begin on" now={p.week ?? 1} list={[[1, 'Monday'], [0, 'Sunday'], [6, 'Saturday']]} set={v => setPrefs({ week: v === 1 ? undefined : v })} />
    <h4>Clock</h4><Pick name="Clock" now={p.hour} list={[[undefined, `Like my device (${local}-hour)`], [12, '12-hour'], [24, '24-hour']]} set={v => setPrefs({ hour: v })} />
    <h3>New pages</h3><h4>Width</h4><Pick name="Width of new pages" now={p.wide} list={[[undefined, 'Normal'], [true as any, 'Full width']]} set={v => setPrefs({ wide: v })} />
    <h4>Font</h4><Pick name="Font of new pages" now={p.font} list={[[undefined, 'The app’s font'], ['serif', 'Serif'], ['mono', 'Typewriter']]} set={v => setPrefs({ font: v })} />
    <h3>Reading and writing</h3>
    <Switch name="Check spelling" about="Underlines words your device does not know." on={p.spell !== false} set={v => setPrefs({ spell: v ? undefined : false })} />
    <Switch name="Preview pages" about="Rest the pointer on a link to a page to see what it is." on={p.peeks !== false} set={v => setPrefs({ peeks: v ? undefined : false })} />
    <Switch name="Show the outline" about="Small lines at the side of a long page, one for each heading." on={p.outline !== false} set={v => setPrefs({ outline: v ? undefined : false })} />
    <Switch name="Less movement" about="Menus and panels appear at once, without sliding or fading." on={!!p.calm} set={v => setPrefs({ calm: v || undefined })} />
    <h3>Sidebar</h3><p className="muted">Choose what it shows. Everything stays within reach through search.</p>
    <div className="switches">{SIDE.map(([k, n]) => <Switch key={k} name={n} on={!hide.includes(k)} set={v => setPrefs({ hide: v ? hide.filter(x => x !== k) : [...hide, k] })} />)}</div></>
}

export const NEWS: [string, string, string][] = [['note', 'Comments', 'On your pages, and where you joined in.'], ['call', 'Mentions', 'When someone writes your name with an @.'], ['given', 'Items given to you', 'When someone puts your name on a task.'], ['due', 'Reminders', 'Dates that come up, in databases and in your text.']]
export function Notifications() {
  const c = useConfig(), quiet = c.prefs?.quiet ?? [], can = !inApp && 'Notification' in window, [state, setState] = useState(can ? Notification.permission : 'denied')
  return <><h1>Notifications</h1><p className="muted">What to speak up about on this device. Everything is still listed in the inbox.</p>
    {NEWS.map(([k, n, about]) => <Switch key={k} name={n} about={about} on={!quiet.includes(k)} set={v => setPrefs({ quiet: v ? quiet.filter(x => x !== k) : [...quiet, k] })} />)}
    <h3>Outside the app</h3>{inApp ? <p className="muted">The app shows news inside its own window for now.</p> : !can ? <p className="muted">This browser cannot show notifications{window.isSecureContext ? '' : ' from an address without https'}.</p> : state === 'granted' ? <p className="muted">On. News also shows as a notification while the app is open in the background. To stop it, change what your browser allows for this site.</p>
      : state === 'denied' ? <p className="muted">Your browser is set to block these. Allow notifications for this site in the browser, then come back.</p> : <><p className="muted">Also show news while the app is open in the background.</p><div className="row-btns"><button className="btn" onClick={() => void Notification.requestPermission().then(setState)}><BellRing size={16} />Turn on</button></div></>}
    <p className="muted small">Nothing is sent while the app is closed.</p></>
}

export const Keys = () => <><h1>Keyboard shortcuts</h1><div className="keys-list">{KEYS.map(([h, l]) => <section key={h}><h3>{h}</h3><dl>{l.map(([what, k]) => <div key={what}><dt>{what}</dt><dd><kbd>{k}</kbd></dd></div>)}</dl></section>)}</div></>

const size = (b: number) => b < 1e6 ? `${Math.ceil(b / 1e3)} KB` : b < 1e9 ? `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB` : `${(b / 1e9).toFixed(1)} GB`
export function Data({ space, bring }: { space: Space; bring: (l: File[]) => void }) {
  const snap = useSnap(space), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [used, setUsed] = useState<{ n: number; safe: boolean } | null>(null)
  useEffect(() => { void Promise.all([navigator.storage?.estimate?.(), navigator.storage?.persisted?.()]).then(([e, safe]) => e?.usage && setUsed({ n: e.usage, safe: !!safe }), () => {}) }, [])
  const out = async () => { setBusy(true); try { const missed = await takeOut(space, null); if (missed.length) toast(`${missed.length} ${missed.length === 1 ? 'file' : 'files'} could not be included.`) } catch (e: any) { toast(e.message) } finally { setBusy(false) } }
  return <><h1>Import and export</h1>
    {!space.readOnly && <><h3>Bring things in</h3><p className="muted">Exports from Notion (choose HTML, which keeps the most) and Obsidian, and Markdown, text, Word, HTML, CSV and zip files. They go into “{snap.name}”.</p><div className="row-btns"><button className="btn" onClick={() => file.current?.click()}><FileUp size={16} />Choose files</button></div>
      <input ref={file} type="file" multiple hidden aria-label="Files to bring in" accept=".md,.markdown,.txt,.csv,.zip,.html,.htm,.docx" onChange={e => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) bring(l) }} /></>}
    <h3>Take everything out</h3><p className="muted">All of “{snap.name}” as one zip: pages as Markdown, databases as CSV, and your files. One page on its own is exported from its ⋯ menu.</p><div className="row-btns"><button className="btn plain" disabled={busy} onClick={() => void out()}><Download size={16} />{busy ? 'Getting it ready…' : 'Export this space'}</button></div>
    {used && <><h3>On this device</h3><p>Your copy takes up {size(used.n)}.</p><p className="muted">{inApp || used.safe ? 'It is kept until you remove it.' : 'Your browser may clear it if the device runs very low on space. A server or an export keeps your pages safe.'}</p></>}</>
}

function Updates() {
  const u = useUpdate(), c = useConfig()
  return <><h3>Updates</h3>{u.to ? <><p><b>Pagebind {u.to} is ready.</b> Your pages stay as they are.</p>{u.news.length > 0 && <><h4>What is new</h4><ul className="update-news">{u.news.map((n, i) => <li key={i}>{n}</li>)}</ul></>}</> : <p className="muted" role="status">{u.doing === 'look' ? 'Looking for a newer version…' : u.fine ? 'You have the newest version.' : 'New versions come from GitHub.'}</p>}
    {u.wrong && <p className="warn" role="alert">{u.wrong}</p>}
    <div className="row-btns">{u.to ? <button className="btn" disabled={!!u.doing} onClick={() => void get()}><ArrowDownToLine size={16} />{u.doing === 'get' ? 'Downloading…' : 'Update now'}</button> : <button className="btn plain" disabled={!!u.doing} onClick={() => void look(true)}><RefreshCw size={16} />Check for updates</button>}</div>
    {u.to && <p className="muted small">Pagebind closes, updates and opens again by itself.</p>}
    <Switch name="Look for updates by itself" about="When the app opens, and once a day. It only asks GitHub for the newest version number." on={c.prefs?.update !== false} set={v => setPrefs({ update: v ? undefined : false })} /></>
}

export function About() {
  const c = useConfig(), [s, setS] = useState<{ version: string; mode: string } | null>(null)
  useEffect(() => { if (c.server) void call('GET', 'info').then(setS, () => {}) }, [c.server])
  return <><h1>About Pagebind</h1><p>Notes, documents, databases and calendars on your own devices and your own server.</p>
    <dl className="about-list"><div><dt>This app</dt><dd>{__VERSION__}{inPhone ? ', for iPhone and iPad' : inDesktop ? ', for Windows' : inPanel ? ', inside Home Assistant' : ', in a browser'}</dd></div>{s && <div><dt>Your server</dt><dd>{s.version}{s.mode === 'sync' ? ', sync only' : ''}</dd></div>}<div><dt>Licence</dt><dd>AGPL-3.0, open source</dd></div></dl>
    {s && s.version !== __VERSION__ && <p className="warn">The app and the server are not the same version. Update the older one so everything works together.</p>}
    {inDesktop && <Updates />}
    <div className="row-btns"><a className="btn plain" href="https://github.com/officialxndr/Pagebind" target="_blank" rel="noreferrer">Source code</a><a className="btn plain" href="https://github.com/officialxndr/Pagebind/issues" target="_blank" rel="noreferrer">Report a problem</a></div></>
}
