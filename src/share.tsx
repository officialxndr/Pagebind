import { useEffect, useState } from 'react'
import { CalendarDays, Copy, ExternalLink, FileText, Globe, TextCursorInput, X } from 'lucide-react'
import { call, config, inPanel } from './config'
import type { Space } from './space'
import { Dialog, Icon, titleOf, toast } from './ui'

type Kind = 'page' | 'form' | 'calendar' | 'agenda'
interface Link { token: string; page: string; kind: Kind; view: string }
const address = (l: Link) => l.kind === 'calendar' || l.kind === 'agenda' ? `${config.server!.url}api/pub/${l.token}/calendar.ics` : config.server!.url + '?p=' + l.token
const copy = (t: string) => void navigator.clipboard?.writeText(t).then(() => toast('Link copied.'), () => toast('Select the link and copy it yourself.'))
const Panel = () => inPanel ? <p className="muted small">You opened Pagebind inside Home Assistant, so this link only opens for people signed in there. Open Pagebind at its own address to get a link that works for others.</p> : null

/** Turns a public link to a page, or to a form when a view is given, on and off. */
export function ShareLink({ kind = 'page', space, page, view, name, onClose }: { kind?: Kind; space: Space; page: string; view?: string; name: string; onClose: () => void }) {
  const [link, setLink] = useState<Link | null>(), [err, setErr] = useState(''), [busy, setBusy] = useState(false), form = kind === 'form', cal = kind === 'calendar'
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f() } catch (e: any) { setErr(e.message) } setBusy(false) }
  useEffect(() => { if (config.server) void run(async () => { if (!cal && (await call('GET', 'info')).mode === 'sync') throw new Error('Your server only syncs. Public links need the full server, because it has to show the page.'); setLink((await call<Link[]>('GET', `spaces/${space.id}/links`)).find(l => l.page === page && l.kind === kind && l.view === (view ?? '')) ?? null) }) }, [])
  return <Dialog className="small-dialog" label={cal ? 'Show in another calendar' : 'Share with a link'} onClose={onClose}><div className="dialog-head"><h2>{cal ? 'Show in another calendar' : form ? 'Share this form' : 'Share with a link'}</h2><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div><div className="body share">
    {!config.server ? <p>Public links are shown by your server. Connect one under Settings, Sync, and come back here.</p> : <>
      <p>{cal ? <>Add this address to Google Calendar, Apple Calendar, Outlook or Home Assistant, and the items of “{name}” show up there with their dates. Changes follow when that calendar next looks, often within a few hours. Anyone with the address can see the names and dates.</> : form ? <>Anyone with the link can answer “{name}” without an account. They see only its questions, never the answers. Questions about people, files, places and other items are left out.</> : <>Anyone with the link can read “{name}” and everything inside it, without an account. That includes rows and columns a view hides. Comments stay private.</>}</p>
      {link ? <><div className="share-link"><input readOnly aria-label="Public link" value={address(link)} onFocus={e => e.target.select()} /><button className="btn" onClick={() => copy(address(link))}><Copy size={16} />Copy</button></div><Panel />
        <div className="share-acts">{cal ? <a href={address(link).replace(/^https?:/, 'webcal:')}><ExternalLink size={15} />Open in my calendar app</a> : <a href={address(link)} target="_blank" rel="noreferrer"><ExternalLink size={15} />See it as a visitor</a>}<button className="link danger" disabled={busy} onClick={() => run(async () => { await call('DELETE', `spaces/${space.id}/links/${link.token}`); setLink(null); toast('The link no longer works.') })}>Stop sharing</button></div></>
        : link === null && <button className="btn" disabled={busy} onClick={() => run(async () => setLink(await call('POST', `spaces/${space.id}/links`, { page, kind, view })))}><Globe size={16} />{cal ? 'Make a calendar address' : 'Make a public link'}</button>}</>}
    {err && <p className="error" role="alert">{err}</p>}</div></Dialog>
}
/** Everything in this space that is open to the world, in one place. */
export function PublicLinks({ space }: { space: Space }) {
  const [list, setList] = useState<Link[]>([]), load = () => call<Link[]>('GET', `spaces/${space.id}/links`).then(setList, () => {}); useEffect(() => void load(), [])
  if (!list.length) return null
  return <><h3>Public links</h3><p className="muted">Anyone who has one of these links can open it without an account.</p><div className="rows">{list.map(l => { const p = space.snap.pages[l.page]; return <div key={l.token}>{l.kind === 'calendar' || l.kind === 'agenda' ? <CalendarDays size={18} /> : l.kind === 'form' ? <TextCursorInput size={18} /> : p ? <Icon page={p} /> : <FileText size={18} />}<b>{l.kind === 'agenda' ? l.view ? 'The whole calendar, with linked calendars' : 'The whole calendar' : p ? titleOf(p) : 'Deleted page'}{l.kind !== 'page' && l.kind !== 'agenda' && `, ${p?.views[l.view]?.name ?? l.kind}`}</b><button className="link" onClick={() => copy(address(l))}>Copy</button><button className="link danger" onClick={() => void call('DELETE', `spaces/${space.id}/links/${l.token}`).then(load, e => toast(e.message))}>Stop sharing</button></div> })}</div></>
}
