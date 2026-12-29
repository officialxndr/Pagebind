import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, CalendarDays, CalendarRange, ChevronRight, ChevronLeft, ChevronsLeft, ChevronsRight, ChevronsUpDown, Cloud, CloudOff, Copy, Database as DbIcon, FileText, FileUp, FolderInput, HardDrive, Home as HomeIcon, Image, Inbox as InboxIcon, Keyboard, Layers, LayoutTemplate, Link2, Maximize2, Lock, Menu as MenuIcon, MessageSquare, MoreHorizontal, Plus, RefreshCw, Search, Settings as Cog, SlidersHorizontal, SmilePlus, SquarePlus, Star, StarOff, Trash2, UserRound, Users, Waypoints, X } from 'lucide-react'
import { goBack } from './phone'
import { config, inApp, prefs, setConfig, useConfig } from './config'
import { wear } from './appearance'
import { SpaceColors, SpaceMark } from './Spaces'
import { addSpace, colorFor, inTrash, kids, open, spaces, startLocal, usePlaced, useSnap, useSpaces, useStatus, type Page, type Space } from './space'
import { pageState, useTexts } from './local'
import { Home, visited } from './Home'
import { BlankTab, TabBar } from './TabBar'
import { blankTab, closeTab, keepTabs, nthTab, openTab, ownWindow, reopenTab, settle, settled, stepTab, useTabs } from './tabs'
import { closePeek, Cover, Dialog, Glyph, go, Icon, linkTo, Menu, ownLink, Resizer, rightClick, RightClickMenu, startDrag, TextField, titleOf, toast, trashPage } from './ui'
import { Database, SubItems } from './Database'
import { AddProp, Avatar, RowProps } from './cells'
import { showTime } from './values'
import { CoverOf, CoverPicker, Credit, MoveCover } from './covers'
import { typing, useBoxSelect } from './select'
import { watch } from './actions'
import { duplicate, kindFor } from './templates'
import { bringIn } from './exchange'
import { Graph } from './graph'
import { Inbox, useNews } from './inbox'
import { journal } from './journal'
import { EmojiPicker } from './emoji'
import { Outline } from './outline'
import { ShareLink } from './share'
import { ViewIcon } from './ViewSettings'
import { askWhere, MoveDialog, PagePeek } from './move'
import { Repeat } from './repeat'
import { LOOKS, Notes, PageFacts, PageHistory, PageLook, PageOut, Shortcuts } from './page'
import { saveAsTemplate, TemplateGallery } from './Gallery'
import { Form, Settings, SignIn, SpaceName, STATUS } from './Settings'
import { useUpdate } from './update'

const SuggestAsViewer = lazy(() => import('./suggest').then(m => ({ default: m.SuggestAsViewer })))
const Agenda = lazy(() => import('./Agenda').then(m => ({ default: m.Agenda })))
const DraftBar = lazy(() => import('./suggest').then(m => ({ default: m.DraftBar })))
const Editor = lazy(() => import('./Editor').then(m => ({ default: m.Editor })))

const parse = () => { const [, s, p, k] = location.hash.replace(/^#/, '').split('/'); return { space: s ?? '', page: p ?? '', peek: k ?? '' } }
export function App() {
  const c = useConfig(), [route, setRoute] = useState(parse), [space, setSpace] = useState<Space | null>(null)
  useStatus() // redraw when a space arrives from the server
  useEffect(() => { const f = () => setRoute(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const id = c.spaces.some(s => s.id === route.space) ? route.space : c.spaces.find(s => c.last?.startsWith(s.id))?.id ?? c.spaces[0]?.id
  useEffect(() => { let on = true; if (id) void open(id).then(s => on && setSpace(s)); else setSpace(null); return () => { on = false } }, [id])
  useEffect(() => keepTabs(c.spaces.map(s => s.id)), [c.spaces])
  if (!c.me || !c.spaces.length || (c.hosted && !c.server)) return <Welcome />
  return <><TabBar space={id!} />{space && space.id === id ? <Workspace key={space.id} space={space} page={route.space === id ? route.page : ''} peek={route.space === id ? route.peek : ''} /> : <div className="blank-screen" />}</>
}

const Logo = () => <svg width="26" height="26" viewBox="7.25 6 52 52" fill="var(--acc)" aria-hidden="true"><rect x="15" y="9" width="10" height="46" rx="3.5" /><path d="M29 12a3 3 0 0 1 3-3h4a15.5 15.5 0 0 1 0 31h-4a3 3 0 0 1-3-3z" /></svg>
function Welcome() {
  const c = useConfig(), [server, setServer] = useState(false)
  const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')
  return <div className="welcome"><div className="welcome-art"><Cover kind="hills" /></div><main><div className="brand"><Logo />Pagebind</div>
    {c.hosted ? <><h1>Welcome home</h1><SignIn url={base} /></>
      : server ? <><h1>Connect to your server</h1><SignIn /><button className="link" onClick={() => setServer(false)}>Back</button></>
      : <><h1>Notes that stay yours</h1><p>Everything is kept on this device. You can connect your own server at any time.</p><Form button="Start writing" fields={[['name', 'Your name', { maxLength: 80, autoComplete: 'name' }]]} run={v => startLocal(v.name.trim() || 'Me')} /><button className="link" onClick={() => setServer(true)}>I already have a server</button></>}</main></div>
}

function Workspace({ space, page, peek }: { space: Space; page: string; peek: string }) {
  const snap = useSnap(space), [settings, setSettings] = useState(''), [find, setFind] = useState(false), [side, setSide] = useState(false), [trash, setTrash] = useState(false), [gallery, setGallery] = useState(false), [keys, setKeys] = useState(false), [inbox, setInbox] = useState(false), [graph, setGraph] = useState(false), news = useNews(space), today = () => go(space.id, journal(space)), files = useRef<HTMLInputElement>(null), tip = useRef(0 as any), c = useConfig(), [sideW, setSideW] = useState(c.side ?? 264), up = useUpdate()
  // Speak up once about each new version. After that the sidebar shows it.
  useEffect(() => { if (up.to && c.told !== up.to) { setConfig({ told: up.to }); if (settings !== 'about') toast(`Pagebind ${up.to} is ready.`, { label: 'See what is new', run: () => setSettings('about') }) } }, [up.to])
  useEffect(() => watch(space), [space]); useLinkMenu(space); const shown = (k: string) => !c.prefs?.hide?.includes(k)
  useLayoutEffect(() => { wear(c.prefs?.plain ? '' : snap.color); return () => wear('') }, [snap.color, c.prefs?.plain])
  const last = config.last?.split('/')[1], blank = page === 'new', home = page === 'home', agenda = page === 'calendar', id = blank || home || agenda ? undefined : snap.pages[page] ? page : last && snap.pages[last] && !inTrash(snap, last) ? last : kids(snap, null)[0]?.id
  const p = id ? snap.pages[id] : undefined, side2 = peek && peek !== id && snap.pages[peek] && !inTrash(snap, peek) ? snap.pages[peek] : undefined
  useEffect(() => { if (id) { visited(space.id, id); setConfig({ last: `${space.id}/${id}` }); if (page !== id) { history.replaceState(history.state, '', `#/${space.id}/${id}`); settled() } } setSide(false) }, [id, page, space])
  useLayoutEffect(settle, [id, home, agenda])
  useEffect(() => { document.title = (news.unread ? `(${news.unread}) ` : '') + (home ? 'Home · Pagebind' : agenda ? 'Calendar · Pagebind' : p ? `${titleOf(p)} · Pagebind` : 'Pagebind') }, [p?.title, !p, home, agenda, news.unread])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { const m = e.ctrlKey || e.metaKey; if (m && !e.shiftKey && e.key.toLowerCase() === 'k' && !(getSelection()?.toString() && (e.target as HTMLElement).closest?.('.bn-editor'))) { e.preventDefault(); setFind(true) } if (e.key === 'Escape' && !e.defaultPrevented && !typing(e.target) && !document.querySelector('.pop,dialog[open],.picked-bar')) closePeek()
      if (m && e.key === '\\') { e.preventDefault(); setConfig({ shut: !config.shut }) } if (m && e.key === '/') { e.preventDefault(); setKeys(true) }
      if (m && e.code === 'KeyN' && (e.altKey || inApp) && !space.readOnly) { e.preventDefault(); act.current.make('page') } if (m && e.altKey && e.code === 'KeyT' && !space.readOnly) { e.preventDefault(); act.current.today() }
      if (ownWindow && m && !e.altKey) { // a browser keeps these keys for its own tabs
        const k = e.key.toLowerCase(), run = k === 't' ? e.shiftKey ? reopenTab : () => blankTab(space.id) : k === 'w' && !e.shiftKey ? () => closeTab(act.current.here) : k === 'tab' ? () => stepTab(e.shiftKey ? -1 : 1) : /^[1-9]$/.test(k) ? () => nthTab(+k) : null
        if (run) { e.preventDefault(); e.stopPropagation(); if (!e.repeat || k === 'tab') run() } }
      if (m && e.key === ',') { e.preventDefault(); setSettings('all') }
      if (m && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest?.('input,textarea,.bn-editor')) { e.preventDefault(); if (e.shiftKey) space.undo.redo(); else space.undo.undo() } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [space])
  const make = (kind: 'page' | 'db', parent: string | null = null) => { const n = kind === 'db' ? space.addDatabase(parent) : space.add({ parent, wide: prefs().wide, font: prefs().font }); if (parent) { setConfig({ open: { ...config.open, [parent]: true } }); void space.line(parent, n) } go(space.id, n); setTimeout(() => { if (!document.activeElement?.closest('.main')) document.querySelector<HTMLElement>('.title')?.focus() }, 80) }
  const { here } = useTabs(), act = useRef({ make, today, here }); act.current = { make, today, here }
  const take = async (l: File[]) => { if (!l.length) return; clearTimeout(tip.current); toast('Bringing your files in…'); try { const d = await bringIn(space, l, null, (n, of) => { if (of > 40 && n % 20 === 0) toast(`Bringing your files in… ${n} of ${of} pages`) }), n = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`; toast(`Added ${n(d.pages, 'page')}${d.rows ? ` and ${n(d.rows, 'row')}` : ''}.${d.missed.length ? ` ${n(d.missed.length, 'file')} could not be added: ${d.missed.slice(0, 3).join(', ')}.` : ''}`); if (d.unset) tip.current = setTimeout(() => toast(`${d.unset} linked ${d.unset === 1 ? 'database has a filter' : 'databases have filters'} that Notion exported without a value. Choose it above the rows.`), 5000); if (d.plain) tip.current = setTimeout(() => toast('Notion’s Markdown export leaves out icons, covers and columns. To keep them, export from Notion as HTML and import that instead.'), 4000); if (d.first) go(space.id, d.first) } catch (e: any) { console.warn(e); toast(e.message) } }
  const commands: Command[] = [{ name: 'Home', words: 'start recent tasks due', icon: <HomeIcon size={18} />, run: () => go(space.id, 'home') }, ...(space.readOnly ? [] : [{ name: 'New page', icon: <FileText size={18} />, run: () => make('page') }, { name: 'New database', icon: <DbIcon size={18} />, run: () => make('db') }, { name: 'Import files', words: 'notion obsidian markdown csv zip', icon: <FileUp size={18} />, run: () => files.current?.click() }, { name: 'Today’s journal', words: 'todays diary daily note', icon: <CalendarDays size={18} />, run: today }]),
    { name: 'Calendar', words: 'agenda schedule google ical events', icon: <CalendarRange size={18} />, run: () => go(space.id, 'calendar') }, { name: 'New tab', words: 'open window', icon: <SquarePlus size={18} />, run: () => blankTab(space.id) }, { name: 'Inbox', words: 'notifications reminders comments', icon: <InboxIcon size={18} />, run: () => setInbox(true) }, { name: 'Graph', words: 'map links network', icon: <Waypoints size={18} />, run: () => setGraph(true) },
    { name: 'Templates', icon: <LayoutTemplate size={18} />, run: () => setGallery(true) }, { name: 'Trash', words: 'deleted', icon: <Trash2 size={18} />, run: () => setTrash(true) }, { name: 'Settings', words: 'appearance theme dark font', icon: <Cog size={18} />, run: () => setSettings('all') }, { name: 'Spaces', words: 'delete leave colour rename workspace', icon: <Layers size={18} />, run: () => setSettings('spaces') }, { name: 'General settings', words: 'week start clock sidebar preferences', icon: <SlidersHorizontal size={18} />, run: () => setSettings('general') }, { name: 'Your profile', words: 'picture photo avatar name colour', icon: <UserRound size={18} />, run: () => setSettings('me') }, { name: 'Keyboard shortcuts', words: 'keys help', icon: <Keyboard size={18} />, run: () => setKeys(true) }]
  const NewMenu = (close: () => void) => <><button className="item" onClick={() => { close(); make('page') }}><FileText size={17} />Page</button><button className="item" onClick={() => { close(); make('db') }}><DbIcon size={17} />Database</button><button className="item" onClick={() => { close(); setGallery(true) }}><LayoutTemplate size={17} />From a template</button><button className="item" onClick={() => { close(); files.current?.click() }}><FileUp size={17} />Import files</button></>
  return <div className={'app' + (side ? ' side-open' : '') + (c.shut ? ' shut' : '')} style={{ '--side-w': sideW + 'px' } as React.CSSProperties}>
    <input ref={files} type="file" multiple hidden aria-label="Files to import" accept=".md,.markdown,.txt,.csv,.zip,.html,.htm,.docx" onChange={e => { const l = [...(e.target.files ?? [])]; e.target.value = ''; void take(l) }} />
    <aside className="side"><Resizer from="right" label="Width of the sidebar" min={200} max={() => Math.min(480, innerWidth * 0.5)} get={() => sideW} set={(n, done) => { setSideW(n); if (done) setConfig({ side: n }) }} reset={() => { setSideW(264); setConfig({ side: undefined }) }} /><SpaceSwitch space={space} onSettings={setSettings} />
      <button className="find" onClick={() => setFind(true)}><Search size={17} /><span>Search or jump to</span><kbd>Ctrl K</kbd></button>
      <div className="side-top"><button aria-current={home ? 'page' : undefined} onClick={() => go(space.id, 'home')}><HomeIcon size={17} />Home</button>{shown('calendar') && <button aria-current={agenda ? 'page' : undefined} onClick={() => go(space.id, 'calendar')}><CalendarRange size={17} />Calendar</button>}{shown('inbox') && <button onClick={() => setInbox(true)}><InboxIcon size={17} />Inbox{news.unread > 0 && <span className="badge">{news.unread}</span>}</button>}{!space.readOnly && shown('today') && <button onClick={today}><CalendarDays size={17} />Today</button>}</div>
      {shown('stars') && <Starred space={space} at={id} />}<div className="side-head"><span>Pages</span>{!space.readOnly && <Menu className="ghost-btn" title="New page or database" width={180} label={<Plus size={17} />}>{NewMenu}</Menu>}</div>
      <Tree space={space} at={id} add={make} />
      <div className="side-foot">{up.to && <button className="has-update" onClick={() => setSettings('about')}><ArrowDownToLine size={17} />Update to {up.to}</button>}{shown('graph') && <button onClick={() => setGraph(true)}><Waypoints size={17} />Graph</button>}{shown('templates') && <button onClick={() => setGallery(true)}><LayoutTemplate size={17} />Templates</button>}<button onClick={() => setTrash(true)}><Trash2 size={17} />Trash</button><button onClick={() => setSettings('all')}><Cog size={17} />Settings</button><SyncState open={() => setSettings('sync')} /></div></aside>
    <button className="shade" aria-label="Close menu" tabIndex={side ? 0 : -1} onClick={() => setSide(false)} />
    <button className="show-side ghost-btn" aria-label="Show the sidebar" title="Show the sidebar (Ctrl \)" onClick={() => setConfig({ shut: false })}><ChevronsRight size={18} /></button>
    <main className="main">{p ? <PageView key={p.id} space={space} page={p} /> : home ? <Home space={space} find={() => setFind(true)} make={() => make('page')} today={today} settings={() => setSettings('all')} /> : agenda ? <Suspense fallback={null}><Agenda space={space} /></Suspense> : blank ? <BlankTab space={space} find={() => setFind(true)} make={() => make('page')} today={today} /> : <div className="empty"><h1>Nothing here yet</h1><p className="muted">Make your first page to get started.</p>{!space.readOnly && <button className="btn" onClick={() => make('page')}><Plus size={16} />New page</button>}</div>}</main>
    {side2 && <Peek space={space} page={side2} />}
    <nav className="bottom" aria-label="Main"><button aria-current={home ? 'page' : undefined} onClick={() => go(space.id, 'home')}><HomeIcon size={22} />Home</button><button aria-current={p ? 'page' : undefined} onClick={() => setSide(true)}><MenuIcon size={22} />Pages</button>{!space.readOnly && <Menu className="bottom-new" title="New" width={180} label={<><Plus size={20} />New</>}>{NewMenu}</Menu>}<button onClick={() => setFind(true)}><Search size={22} />Search</button>{shown('calendar') ? <button aria-current={agenda ? 'page' : undefined} onClick={() => go(space.id, 'calendar')}><CalendarRange size={22} />Calendar</button> : <button onClick={() => setInbox(true)}><InboxIcon size={22} />Inbox</button>}</nav>
    {settings && <Settings space={space} tab={settings} onClose={() => setSettings('')} bring={l => void take(l)} />}{find && <Find space={space} at={id} commands={commands} onClose={() => setFind(false)} />}{inbox && <Inbox space={space} news={news} onClose={() => setInbox(false)} />}{graph && <Graph space={space} at={id} onClose={() => setGraph(false)} />}{keys && <Shortcuts onClose={() => setKeys(false)} />}{trash && <Trash space={space} onClose={() => setTrash(false)} />}{gallery && <TemplateGallery space={space} onClose={() => setGallery(false)} />}<RightClickMenu /><MoveDialog /><PagePeek space={space} />
  </div>
}

/** A row opened beside the page it belongs to. */
function Peek({ space, page }: { space: Space; page: Page }) {
  const c = useConfig(), [w, setW] = useState(c.peek ?? 0), most = () => Math.max(420, innerWidth - 420)
  const mid = c.centre && innerWidth > 760
  return <>{mid && <button className="peek-shade" aria-label="Close the item" onClick={closePeek} />}<aside className={'peek' + (mid ? ' centre' : '')} aria-label={titleOf(page)} style={mid ? undefined : w ? { width: `min(${w}px,calc(100vw - 420px))` } : undefined}>{!mid && <Resizer from="left" label="Width of this panel" min={380} max={most} get={() => document.querySelector('.peek')!.getBoundingClientRect().width} set={(n, done) => { setW(n); if (done) setConfig({ peek: n }) }} />}
    <div className="peek-in"><PageView key={page.id} space={space} page={page} peek /></div></aside></>
}
function SyncState({ open }: { open: () => void }) {
  const s = useStatus(), I = s === 'local' ? HardDrive : s === 'online' ? Cloud : s === 'connecting' ? RefreshCw : CloudOff
  return <button className={'sync-state ' + s} onClick={open}><I size={17} />{STATUS[s]}</button>
}
function SpaceSwitch({ space, onSettings }: { space: Space; onSettings: (t: string) => void }) {
  useSpaces()
  const c = useConfig(), snap = useSnap(space)
  return <div className="switch"><Logo /><Menu className="switch-btn" title="Switch space" width={290} label={<>{(snap.color || snap.icon) && <SpaceMark space={space} />}<b>{snap.name}</b><ChevronsUpDown size={15} /></>}>{close => <>
    <label className="field">Space name<SpaceName space={space} /></label>{!space.readOnly && <SpaceColors space={space} />}<button className="item" onClick={() => { close(); onSettings('spaces') }}><Cog size={17} />Space settings</button><button className="item" onClick={() => { close(); onSettings('me') }}><Avatar p={{ name: c.me?.name ?? '?', color: c.face?.color ?? colorFor(c.me?.id ?? ''), face: c.face?.face }} />Your profile</button>{c.server && <button className="item" onClick={() => { close(); onSettings('people') }}><Users size={17} />Share this space</button>}
    <h4>Your spaces</h4>{c.spaces.map(s => <button key={s.id} className="item" aria-pressed={s.id === space.id} onClick={() => { close(); go(s.id) }}><SpaceMark space={spaces.get(s.id)} /><span className="clip">{spaces.get(s.id)?.snap.name || 'Loading…'}</span>{s.role === 'viewer' && <span className="end muted">View only</span>}</button>)}
    <button className="item sep" onClick={async () => { close(); go(await addSpace('New space')) }}><Plus size={16} />New space</button></>}</Menu><button className="ghost-btn hide-side" aria-label="Hide the sidebar" title="Hide the sidebar (Ctrl \)" onClick={() => setConfig({ shut: true })}><ChevronsLeft size={18} /></button></div>
}

/** An app window of its own has no browser buttons, so it gets these. */
function BackForward() {
  const nav = (window as any).navigation, [, look] = useState(0); useEffect(() => { const f = () => look(n => n + 1); nav?.addEventListener('currententrychange', f); return () => nav?.removeEventListener('currententrychange', f) }, [nav])
  return <span className="back-fwd"><button className="ghost-btn" aria-label="Back" title="Back (Alt ←)" disabled={nav && !nav.canGoBack} onClick={() => history.back()}><ArrowLeft size={18} /></button><button className="ghost-btn" aria-label="Forward" title="Forward (Alt →)" disabled={nav && !nav.canGoForward} onClick={() => history.forward()}><ArrowRight size={18} /></button></span>
}

interface Command { name: string; words?: string; icon: React.ReactNode; run: () => void }
/** This person's own short list, above everyone's pages. */
function Starred({ space, at }: { space: Space; at?: string }) {
  const snap = useSnap(space); useConfig(); const l = snap.stars.map(i => { const [page, v] = i.split('//v-'), [view, on] = v?.split('@') ?? []; return { key: i, p: snap.pages[page], v: snap.pages[page]?.views[view], to: v ? `${on && snap.pages[on] ? on : page}//v-${view}` : page } }).filter(x => x.p && !inTrash(snap, x.p.id)); if (!l.length) return null
  return <section><div className="side-head"><span>Favourites</span></div><nav className="tree stars-list" aria-label="Favourites"><ul>{l.map(({ key, p, v, to }) => { const on = v ? location.hash.endsWith('/' + to) : p.id === at && !location.hash.includes('//v-'); return <li key={key}><div className={'node flat' + (on ? ' at' : '')} onContextMenu={e => rightClick(e, 210, close => v ? <><LinkActions space={space} to={to} close={close} /><button className="item" onClick={() => { space.star(key); close() }}><StarOff size={16} />Remove from favourites</button></> : <PageActions space={space} p={p} close={close} />)}><a href={`#/${space.id}/${to}`} draggable={false} aria-current={on ? 'page' : undefined}>{v ? <ViewIcon view={v} size={17} /> : <Icon page={p} size={17} />}<span title={v ? `${v.name}, ${titleOf(p)}` : undefined}>{v ? v.name : titleOf(p)}</span></a></div></li> })}</ul></nav></section>
}
function Tree({ space, at, add }: { space: Space; at?: string; add: (k: 'page' | 'db', parent: string) => void }) {
  const snap = useSnap(space), c = useConfig(), [over, setOver] = useState<{ id: string; w: 'before' | 'after' | 'inside' } | null>(null)
  const where = (y: number) => (y < 0.27 ? 'before' : y > 0.73 ? 'after' : 'inside') as 'before' | 'after' | 'inside'
  const item = (p: Page, depth: number): React.ReactNode => {
    const list = kids(snap, p.id).filter(k => k.kind !== 'row'), isOpen = c.open[p.id] ?? false
    return <li key={p.id}><div className={'node' + (p.id === at ? ' at' : '') + (over?.id === p.id ? ' ' + over.w : '')} data-drop="tree" data-id={p.id} onContextMenu={e => { if (e.currentTarget.contains(e.target as Node)) rightClick(e, 200, close => <PageActions space={space} p={p} close={close} />) }} style={{ paddingLeft: 4 + depth * 16 }} onPointerDown={e => { if (!space.readOnly && !(e.target as HTMLElement).closest('.node-act')) startDrag(e, (el, y) => setOver(el?.dataset.drop === 'tree' ? { id: el.dataset.id!, w: where(y) } : null), (el, y) => { if (el.dataset.drop === 'tree') { const was = p.parent; space.move(p.id, el.dataset.id!, where(y)); void space.rehome([p.id], [was], space.snap.pages[p.id]?.parent ?? null); if (where(y) === 'inside') setConfig({ open: { ...config.open, [el.dataset.id!]: true } }) } }) }}>
      <button className="twist node-act" aria-label={(isOpen ? 'Collapse ' : 'Expand ') + titleOf(p)} aria-expanded={isOpen} style={{ visibility: list.length ? undefined : 'hidden' }} onClick={() => setConfig({ open: { ...c.open, [p.id]: !isOpen } })}><ChevronRight size={15} /></button>
      <a href={`#/${space.id}/${p.id}`} draggable={false} aria-current={p.id === at ? 'page' : undefined}><Icon page={p} size={17} /><span>{titleOf(p)}</span></a>
      {!space.readOnly && <span className="node-act acts"><Menu className="ghost-btn" title={`More for ${titleOf(p)}`} width={200} label={<MoreHorizontal size={16} />}>{close => <PageActions space={space} p={p} close={close} />}</Menu>{p.kind !== 'db' && <button className="ghost-btn" aria-label={`Add a page inside ${titleOf(p)}`} onClick={() => add('page', p.id)}><Plus size={16} /></button>}</span>}</div>
      {isOpen && !!list.length && <ul>{list.map(k => item(k, depth + 1))}</ul>}</li>
  }
  return <nav className="tree" aria-label="Pages"><ul>{kids(snap, null).map(p => item(p, 0))}</ul></nav>
}
/** What a right click on any link to a page offers. */
function LinkActions({ space, to, close }: { space: Space; to: string; close: () => void }) {
  const act = (f: () => void) => () => { close(); f() }, at = `#/${space.id}/${to}`
  return <><button className="item" onClick={act(() => { location.hash = at })}><ArrowRight size={16} />Open</button><button className="item wide-only" onClick={act(() => openTab(at))}><SquarePlus size={16} />Open in new tab</button><button className="item wide-only" onClick={act(() => openTab(at, false))}><SquarePlus size={16} />Open in new tab, behind this one</button>
    <button className="item" onClick={act(() => void navigator.clipboard?.writeText(linkTo(space.id, to)).then(() => toast('Link copied.')))}><Link2 size={16} />Copy link</button></>
}
/** Links to pages are everywhere: in text, above a page, on Home. A right click on any of them opens this. */
function useLinkMenu(space: Space) {
  useEffect(() => {
    const f = (e: MouseEvent) => {
      if (e.defaultPrevented) return; const el = (e.target as Element).closest?.('[data-page-link],a[href*="#/"]'); if (!el || getSelection()?.toString() && el.closest('.bn-editor')) return
      const own = el.getAttribute('data-page-link') ? { space: space.id, page: el.getAttribute('data-page-link')!, block: '' } : ownLink((el as HTMLAnchorElement).href); if (!own || own.space !== space.id || !space.snap.pages[own.page]) return
      rightClick(e, 260, close => <LinkActions space={space} to={own.page + (own.block ? '//' + own.block : '')} close={close} />)
    }
    addEventListener('contextmenu', f); return () => removeEventListener('contextmenu', f)
  }, [space])
}
function PageActions({ space, p, close }: { space: Space; p: Page; close: () => void }) {
  const on = space.snap.stars.includes(p.id)
  return <><button className="item wide-only" onClick={() => { close(); openTab(`#/${space.id}/${p.id}`) }}><SquarePlus size={16} />Open in new tab</button>{p.kind !== 'template' && <button className="item" onClick={() => { space.star(p.id); close() }}>{on ? <StarOff size={16} /> : <Star size={16} />}{on ? 'Remove from favourites' : 'Add to favourites'}</button>}<button className="item" onClick={() => { void navigator.clipboard?.writeText(linkTo(space.id, p.id)).then(() => toast('Link copied.')); close() }}><Link2 size={16} />Copy link</button>
    {!space.readOnly && <><button className="item" onClick={() => { close(); duplicate(space, p.id, { parent: p.parent, title: `${titleOf(p)} copy` }).then(n => { if (p.parent) void space.line(p.parent, n); go(space.id, n) }, e => toast(e.message)) }}><Copy size={16} />Duplicate</button>
    {p.kind !== 'template' && <button className="item" onClick={() => { close(); askWhere(space, [p.id]) }}><FolderInput size={16} />Move to</button>}
    {p.kind !== 'template' && p.kind !== 'row' && <button className="item" onClick={() => { close(); void saveAsTemplate(space, p) }}><LayoutTemplate size={16} />Save as template</button>}
    <button className="item danger" onClick={() => { close(); trashPage(space, p.id); if (location.hash.split('/')[3] === p.id) closePeek(); else if (location.hash.split('/')[2] === p.id) { const n = p.parent && space.snap.pages[p.parent] ? p.parent : kids(space.snap, null)[0]?.id; go(space.id, n) } }}><Trash2 size={16} />Move to trash</button></>}</>
}

function PageView({ space, page: p, peek }: { space: Space; page: Page; peek?: boolean }) {
  const [talk, setTalk] = useState(false), [talkTo, setTalkTo] = useState<HTMLElement | null>(null), [say, setSay] = useState(false), [past, setPast] = useState(false), [share, setShare] = useState(false), [trial, setTrial] = useState(false)
  const box = useRef<HTMLElement>(null); useBoxSelect(box, space.readOnly)
  const snap = useSnap(space), viewer = space.readOnly, off = viewer || !!p.locked || !!p.draft, title = useRef<HTMLTextAreaElement>(null), [draft, setDraft] = useState(p.title), typing = useRef(false)
  useEffect(() => { if (p.kind === 'row' && !p.title && !off) title.current?.focus() }, [])
  useEffect(() => { if (!typing.current) setDraft(p.title) }, [p.title])
  useEffect(() => { const t = title.current; if (t) { t.style.height = '0'; t.style.height = t.scrollHeight + 'px' } })
  useEffect(() => { // a link to one block: go there and point it out
    const id = location.hash.split('/')[4]; if (!id || peek || !/^[\w-]+$/.test(id)) return
    let n = 0; const t = setInterval(() => { const el = box.current?.querySelector(`.bn-block-outer[data-id="${id}"]`); if (el || n++ > 40) clearInterval(t); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('found'); setTimeout(() => el.classList.remove('found'), 2500) } }, 100); return () => clearInterval(t)
  }, [location.hash])
  const isDb = p.kind === 'db' || p.kind === 'template' && kindFor(p) === 'db', db = (p.kind === 'row' || p.kind === 'template') && p.parent ? snap.pages[p.parent] : undefined
  const crumbs: Page[] = []; for (let x = p.parent; x && snap.pages[x] && crumbs.length < 20 && !crumbs.includes(snap.pages[x]); x = snap.pages[x].parent) crumbs.unshift(snap.pages[x])
  const linking = (id: string): Page[] => Object.values(snap.pages).filter(x => x.links?.includes(id) && x.id !== p.id && !inTrash(snap, x.id)), back = [...new Set(linking(p.id).flatMap(x => x.kind === 'synced' ? linking(x.id) : x))].filter(x => x.kind !== 'synced' && x.kind !== 'template'), gone = inTrash(snap, p.id)
  const placed = usePlaced(space, isDb ? '' : p.id), inside = placed ? kids(snap, p.id).filter(k => !placed.has(k.id)) : []
  return <article ref={box} className={'page ' + (isDb ? 'db' : p.draft ? 'draft' : p.kind) + (p.small ? ' small-text' : '') + (p.wide ? ' full' : '') + (talk ? ' talking' : '')}>
    <header className="topbar">{peek && <><button className="ghost-btn" aria-label="Close" title="Close" onClick={closePeek}>{config.centre && innerWidth > 760 ? <X size={18} /> : <ChevronsRight size={18} />}</button><button className="ghost-btn" aria-label="Open as a full page" title="Open as a full page" onClick={() => go(space.id, p.id)}><Maximize2 size={16} /></button></>}{!peek && <button className="ghost-btn phone-only phone-back" aria-label="Go back" onClick={() => goBack(space.id, p.parent)}><ChevronLeft size={25} /></button>}{!peek && ownWindow && <BackForward />}<div className="crumbs">{crumbs.map(c => <span key={c.id}><a href={`#/${space.id}/${c.id}`}>{titleOf(c)}</a><i>/</i></span>)}<span>{p.draft ? 'Suggested changes' : titleOf(p)}</span></div>{viewer && <span className="chip c-gray">View only</span>}{p.locked && <button className="chip c-gray lock" disabled={viewer} title={viewer ? undefined : 'Unlock this page'} onClick={() => space.set(p.id, { locked: undefined })}><Lock size={13} />Locked</button>}
      {!gone && !p.draft && <>{!isDb && <button className="ghost-btn" aria-label="Comments in the text" title="Comments in the text" aria-pressed={talk} onClick={() => setTalk(!talk)}><MessageSquare size={17} /></button>}{p.kind !== 'template' && <button className={'ghost-btn star' + (snap.stars.includes(p.id) ? ' on' : '')} aria-label={snap.stars.includes(p.id) ? 'Remove from favourites' : 'Add to favourites'} title={snap.stars.includes(p.id) ? 'Remove from favourites' : 'Add to favourites'} onClick={() => space.star(p.id)}><Star size={17} /></button>}
      <Menu className="ghost-btn" title="Page options" width={250} label={<MoreHorizontal size={19} />}>{close => <>{!viewer && <PageLook space={space} p={p} close={close} history={() => setPast(true)} />}<div className="sep" /><PageActions space={space} p={p} close={close} /><div className="sep" /><PageOut space={space} p={p} close={close} share={() => setShare(true)} suggest={config.server && ['page', 'row'].includes(p.kind) ? () => setTrial(true) : undefined} /><PageFacts space={space} p={p} /></>}</Menu></>}</header>
    {trial && <Suspense fallback={null}><SuggestAsViewer space={space} p={p} onClose={() => setTrial(false)} /></Suspense>}
    {share && <ShareLink space={space} page={p.id} name={titleOf(p)} onClose={() => setShare(false)} />}
    {past && <PageHistory space={space} id={p.id} onClose={() => setPast(false)} />}
    {talk && <aside className="talk"><div><div className="talk-head"><h3>Comments in the text</h3><button className="ghost-btn" aria-label="Close comments" onClick={() => setTalk(false)}><X size={17} /></button></div><p className="muted small">{viewer ? 'What others said about parts of this page.' : 'Mark some text, then choose the speech bubble to comment on it.'}</p><div className="bn-talk" ref={setTalkTo} /></div></aside>}
    {!isDb && !peek && prefs().outline !== false && <Outline space={space} id={p.id} />}
    {gone && <div className="notice">This page is in the trash.{!viewer && <button className="link" onClick={() => { let t: Page | undefined = p; while (t && !t.trashed) t = t.parent ? snap.pages[t.parent] : undefined; if (t) space.restore(t.id) }}>Restore it</button>}</div>}
    {p.draft && <Suspense fallback={null}><DraftBar space={space} p={p} /></Suspense>}
    {p.kind === 'template' && <div className="notice calm"><LayoutTemplate size={17} />You are editing a template. {db ? `New rows in ${titleOf(db)} can start from it.` : 'Copies you already made stay as they are.'}</div>}
    {p.cover && !off ? <MoveCover space={space} page={p} /> : p.cover && <div className="cover-box"><CoverOf value={p.cover} y={p.coverY} /><Credit c={p.credit} /></div>}
    <div className={isDb ? 'wide' : 'col'} style={p.font && { '--font': LOOKS[p.font], fontFamily: LOOKS[p.font] } as React.CSSProperties}>
      <div className={'head' + (p.cover ? ' has-cover' : '')}>
        {p.icon && (off ? <span className="big-icon"><Glyph icon={p.icon} /></span> : <IconMenu space={space} p={p} className="big-icon" label={<Glyph icon={p.icon} />} />)}
        {!off && <div className="head-acts">{!p.icon && <IconMenu space={space} p={p} className="soft" label={<><SmilePlus size={16} />Add icon</>} />}
          <Menu className="soft" title={p.cover ? 'Change cover' : 'Add cover'} width={480} label={<><Image size={16} />{p.cover ? 'Change cover' : 'Add cover'}</>}>{close => <CoverPicker space={space} page={p} close={close} />}</Menu>{p.kind === 'page' && !snap.notes.some(n => n.page === p.id) && <button className="soft" onClick={() => { setSay(true); setTimeout(() => box.current?.querySelector<HTMLElement>('.notes textarea')?.focus(), 30) }}><MessageSquare size={16} />Add comment</button>}</div>}
        <textarea ref={title} className="title" rows={1} aria-label="Title" placeholder="Untitled" readOnly={off} value={draft} onFocus={() => (typing.current = true)} onBlur={() => { typing.current = false; setDraft(space.snap.pages[p.id]?.title ?? '') }} onChange={e => { const v = e.target.value.replace(/\n/g, ' '); setDraft(v); space.set(p.id, { title: v }) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); box.current?.querySelector<HTMLElement>('.bn-editor')?.focus() } }} />
        {p.kind === 'db' && (off ? p.about && <p className="db-about">{p.about}</p> : <TextField tall className="db-about" aria-label="About this database" placeholder="Add a description" value={p.about ?? ''} onSave={v => space.set(p.id, { about: v.trim() || undefined })} />)}
      </div>
      {db && <RowProps space={space} db={db} row={p}>{p.kind === 'row' && <Repeat space={space} row={p} db={db} />}{!off && <AddProp space={space} db={db} />}</RowProps>}
      {p.kind === 'row' && <SubItems space={space} row={p} />}
      {p.kind !== 'template' && !p.draft && !isDb && <Notes space={space} page={p.id} open={say || p.kind === 'row'} />}
      {isDb ? <Database space={space} id={p.id} /> : <><Suspense fallback={<div className="editor-wait" />}><Editor space={space} id={p.id} talk={talk ? talkTo : null} /></Suspense>
        {!!inside.length && <section className="inside" aria-label="Pages inside this page" onClick={e => { const d = box.current?.querySelector<HTMLElement>('.bn-editor'); if (e.target === e.currentTarget && d) { d.focus(); getSelection()?.selectAllChildren(d); getSelection()?.collapseToEnd() } }}>{inside.map(x => <div key={x.id}><a className="pagelink" href={`#/${space.id}/${x.id}`}><Icon page={x} size={18} />{titleOf(x)}</a>{!off && <button className="soft" title="This page is kept in here, but has no line in the text. Put it back, then drag it where you like." onClick={() => void space.line(p.id, x.id)}><Plus size={15} />Put back on the page</button>}</div>)}</section>}</>}
      {!!back.length && <section className="refs"><h4>Linked from</h4>{back.map(x => <a key={x.id} href={`#/${space.id}/${x.id}`}><Icon page={x} size={17} />{titleOf(x)}</a>)}</section>}
    </div></article>
}
const IconMenu = ({ space, p, className, label }: { space: Space; p: Page; className: string; label: React.ReactNode }) => <Menu className={className} title={p.icon ? 'Change icon' : 'Add icon'} width={328} label={label}>{close => <><EmojiPicker pictures pick={e => { space.set(p.id, { icon: e }); close() }} />{p.icon && <button className="item" onClick={() => { space.set(p.id, { icon: '' }); close() }}><Trash2 size={16} />Remove icon</button>}</>}</Menu>

const KINDS: [string, string, (p: Page) => boolean][] = [['page', 'Pages', p => p.kind === 'page'], ['db', 'Databases', p => p.kind === 'db'], ['row', 'Items', p => p.kind === 'row']], WHEN: [string, string, number][] = [['day', 'Today', 1], ['week', 'Past week', 7], ['month', 'Past month', 31]]
/** Text with the words that were looked for picked out. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>
  return <>{text.split(new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')).map((t, i) => i % 2 ? <mark key={i}>{t}</mark> : t)}</>
}
function Find({ space, at, commands, onClose }: { at?: string; space: Space; commands: Command[]; onClose: () => void }) {
  const snap = useSnap(space), texts = useTexts(), [q, setQ] = useState(''), [i, setI] = useState(0), [kind, setKind] = useState(''), [when, setWhen] = useState(''), [inside, setInside] = useState(false), [names, setNames] = useState(false), here = at ? snap.pages[at] : undefined, box = useRef<HTMLDivElement>(null)
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean), path = (p: Page) => { const l: string[] = []; for (let x = p.parent; x && snap.pages[x] && l.length < 5; x = snap.pages[x].parent) l.unshift(titleOf(snap.pages[x])); return l.join(' / ') }
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const ok = KINDS.find(k => k[0] === kind)?.[2], since = when ? new Date().setHours(0, 0, 0, 0) - (WHEN.find(w => w[0] === when)![2] - 1) * 864e5 : 0
    return Object.values(snap.pages).filter(p => p.kind !== 'synced' && p.updated >= since && (!ok || ok(p)) && !(inside && at && (p.id === at || !space.under(p.id, at))) && !inTrash(snap, p.id)).flatMap(p => {
      const t = titleOf(p).toLowerCase(), body = [p.id, ...(p.links ?? []).filter(i => snap.pages[i]?.kind === 'synced')].map(i => pageState.get(i)?.text ?? '').join(' '), b = body.toLowerCase()
      if (!words.every(w => t.includes(w) || !names && b.includes(w))) return []
      const at = names ? -1 : words.length ? b.indexOf(words[0]) : -1
      return [{ p, score: (words.length && words.every(w => t.includes(w)) ? 2 : 0) + (words[0] && t.startsWith(words[0]) ? 1 : 0), bit: at >= 0 ? (at > 30 ? '…' : '') + body.slice(Math.max(0, at - 30), at + 90) : '' }]
    }).sort((a, b) => b.score - a.score || b.p.updated - a.p.updated).slice(0, 30)
  }, [q, snap, texts, kind, when, inside, names, at])
  const words = q.toLowerCase().trim(), cmds = words && !kind && !when && !inside && !names ? commands.filter(c => (c.name + ' ' + (c.words ?? '')).toLowerCase().includes(words)) : [], total = hits.length + cmds.length
  const run = (n: number) => { const h = hits[n], c = cmds[n - hits.length]; if (h) { onClose(); go(space.id, h.p.id) } else if (c) { onClose(); c.run() } }
  return <Dialog className="finder find-all" onClose={onClose} label="Search"><button className="find-cancel" onClick={onClose}>Cancel</button><input aria-label="Search" placeholder="Search pages, or type what you want to do" value={q} onChange={e => { setQ(e.target.value); setI(0) }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(i + 1, total - 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(i - 1, 0)) } if (e.key === 'Enter') run(i) }} />
    <div ref={box} className="narrow" role="group" aria-label="Narrow the search">{KINDS.map(([k, n]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(kind === k ? '' : k); setI(0) }}>{n}</button>)}<i />{WHEN.map(([k, n]) => <button key={k} aria-pressed={when === k} title={`Changed ${n.toLowerCase()}`} onClick={() => { setWhen(when === k ? '' : k); setI(0) }}>{n}</button>)}<i /><button aria-pressed={names} onClick={() => { setNames(!names); setI(0) }}>Names only</button>{here && <button aria-pressed={inside} onClick={() => { setInside(!inside); setI(0) }}>Inside {titleOf(here)}</button>}</div>
    <div className="hits">{!q && <h4>Recently edited</h4>}{hits.map((h, n) => <button key={h.p.id} ref={el => { if (n === i) el?.scrollIntoView({ block: 'nearest' }) }} className={n === i ? 'on' : ''} onPointerMove={() => setI(n)} onClick={() => run(n)}><Icon page={h.p} /><span><b><Marked text={titleOf(h.p)} words={terms} />{path(h.p) && <i className="path">{path(h.p)}</i>}</b>{h.bit && <small><Marked text={h.bit} words={terms} /></small>}</span></button>)}{!!cmds.length && <h4>Do</h4>}{cmds.map((c, k) => { const n = hits.length + k; return <button key={c.name} ref={el => { if (n === i) el?.scrollIntoView({ block: 'nearest' }) }} className={n === i ? 'on' : ''} onPointerMove={() => setI(n)} onClick={() => run(n)}>{c.icon}<span><b>{c.name}</b></span></button> })}{!total && <p className="muted pad">{q ? `Nothing matches “${q}”${kind || when || inside || names ? ' with these choices' : ''}.` : 'Nothing fits these choices.'}</p>}</div></Dialog>
}
function Trash({ space, onClose }: { space: Space; onClose: () => void }) {
  const snap = useSnap(space), [q, setQ] = useState(''), [sure, setSure] = useState(false), all = Object.values(snap.pages).filter(p => p.trashed && !p.draft).sort((a, b) => b.trashed! - a.trashed!), list = all.filter(p => titleOf(p).toLowerCase().includes(q.trim().toLowerCase()))
  useEffect(() => { if (!space.readOnly) for (const p of Object.values(snap.pages)) if (p.draft && p.trashed && Date.now() - p.trashed > 864e5) space.erase(p.id) }, []) // suggestions that were dealt with
  return <Dialog className="finder trash" onClose={onClose} label="Trash"><div className="dialog-head"><h2>Trash</h2>{!space.readOnly && all.length > 1 && (sure ? <span className="sure"><span className="muted">Delete all {all.length} for good?</span><button className="link danger" onClick={() => { all.forEach(p => space.snap.pages[p.id] && space.erase(p.id)); setSure(false) }}>Delete all</button><button className="link" onClick={() => setSure(false)}>Keep</button></span> : <button className="link danger" onClick={() => setSure(true)}>Empty the trash</button>)}<button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div>{(all.length > 5 || q) && <input aria-label="Find in the trash" placeholder="Find in the trash" value={q} onChange={e => setQ(e.target.value)} />}<div className="rows">{list.map(p => <div key={p.id}><Icon page={p} /><b>{titleOf(p)}<small>{[p.parent && snap.pages[p.parent] && `From ${titleOf(snap.pages[p.parent])}`, `Deleted ${showTime(p.trashed!)}`].filter(Boolean).join('. ')}</small></b>{!space.readOnly && <><button className="link" onClick={() => space.restore(p.id)}>Restore</button><button className="link danger" onClick={() => confirm(`Delete “${titleOf(p)}” and everything inside it for good?`) && space.erase(p.id)}>Delete</button></>}</div>)}{!list.length && <p className="muted pad">{all.length ? 'Nothing in the trash by that name.' : 'The trash is empty.'}</p>}</div></Dialog>
}
