import { useEffect, useRef, useState } from 'react'
import { CalendarDays, CalendarRange, Copy, FileText, House, Plus, RotateCcw, Search, X } from 'lucide-react'
import { inTrash, spaces, useSnap, type Space } from './space'
import { blankTab, canReopen, closeOthers, closeTab, moveTab, openTab, ownWindow, reopenTab, showTab, useTabs, type Tab } from './tabs'
import { go, Icon, rightClick, startDrag, titleOf } from './ui'

/** The pages open at once. In a browser, which has tabs of its own, it only shows once there are two. */
export function TabBar({ space }: { space: string }) {
  const { tabs, here } = useTabs(), [over, setOver] = useState<{ id: string; after: boolean } | null>(null)
  if (!ownWindow && tabs.length < 2) return null
  return <nav className="page-tabs" aria-label="Open tabs">{tabs.map(t => <One key={t.id} t={t} on={t.id === here} only={tabs.length < 2} over={over?.id === t.id ? over.after ? ' after' : ' before' : ''} setOver={setOver} />)}
    <button className="ghost-btn" aria-label="New tab" title={ownWindow ? 'New tab (Ctrl T)' : 'New tab'} onClick={() => blankTab(space)}><Plus size={17} /></button></nav>
}
function One({ t, on, only, over, setOver }: { t: Tab; on: boolean; only: boolean; over: string; setOver: (o: { id: string; after: boolean } | null) => void }) {
  const [, s, page, peek] = t.at.split('/'), space = spaces.get(s), el = useRef<HTMLDivElement>(null), blank = page === 'new', home = page === 'home', agenda = page === 'calendar'
  useEffect(() => { if (on) el.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [on])
  const name = home ? <><House size={15} /><span>Home</span></> : agenda ? <><CalendarRange size={15} /><span>Calendar</span></> : blank ? 'New tab' : space ? <Name space={space} page={page} /> : 'Loading…'
  return <div ref={el} className={'page-tab' + (on ? ' on' : '') + over} data-drop="tab" data-id={t.id}
    onPointerDown={e => { if (!(e.target as HTMLElement).closest('.ghost-btn')) startDrag(e, (el, _y, x) => setOver(el?.dataset.drop === 'tab' && el.dataset.id !== t.id ? { id: el.dataset.id!, after: x > 0.5 } : null), (el, _y, x) => { if (el.dataset.drop === 'tab') moveTab(t.id, el.dataset.id!, x > 0.5) }) }}
    onMouseDown={e => { if (e.button === 1) e.preventDefault() }} onAuxClick={e => { if (e.button === 1) { e.preventDefault(); closeTab(t.id) } }}
    onContextMenu={e => rightClick(e, 210, close => { const act = (f: () => void) => () => { close(); f() }; return <>
      <button className="item" onClick={act(() => openTab(t.at))}><Copy size={16} />Duplicate tab</button>
      {canReopen() && <button className="item" onClick={act(reopenTab)}><RotateCcw size={16} />Reopen closed tab</button>}
      {!only && <><button className="item sep" onClick={act(() => closeTab(t.id))}><X size={16} />Close tab</button><button className="item" onClick={act(() => closeOthers(t.id))}><X size={16} />Close other tabs</button></>}</> })}>
    <button className="tab-name" aria-current={on ? 'page' : undefined} onClick={() => showTab(t.id)}>{name}{peek && space ? <span className="sr"> and <Name space={space} page={peek} /></span> : null}</button>
    {!only && <button className="ghost-btn" aria-label="Close tab" title={ownWindow && on ? 'Close tab (Ctrl W)' : 'Close tab'} onClick={() => closeTab(t.id)}><X size={14} /></button>}</div>
}
function Name({ space, page }: { space: Space; page: string }) {
  const p = useSnap(space).pages[page]; return p ? <><Icon page={p} size={15} /><span title={titleOf(p)}>{titleOf(p)}</span></> : <span>{page ? 'Page not found' : space.snap.name}</span>
}

/** What a new tab shows until a page is chosen. */
export function BlankTab({ space, find, make, today }: { space: Space; find: () => void; make: () => void; today: () => void }) {
  const snap = useSnap(space), l = Object.values(snap.pages).filter(p => p.kind !== 'synced' && p.kind !== 'template' && !inTrash(snap, p.id)).sort((a, b) => b.updated - a.updated).slice(0, 10)
  return <div className="blank-tab"><h1>New tab</h1><div className="row-btns"><button className="btn" onClick={find}><Search size={16} />Search</button>{!space.readOnly && <><button className="btn plain" onClick={make}><FileText size={16} />New page</button><button className="btn plain" onClick={today}><CalendarDays size={16} />Today</button></>}</div>
    {!!l.length && <><h4>Recently edited</h4>{l.map(p => <button key={p.id} className="item" onClick={() => go(space.id, p.id)}><Icon page={p} size={17} /><span>{titleOf(p)}</span>{p.parent && snap.pages[p.parent] && <span className="end muted">{titleOf(snap.pages[p.parent])}</span>}</button>)}</>}</div>
}
