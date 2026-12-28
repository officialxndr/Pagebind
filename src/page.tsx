// What a page offers besides its text: how it looks, what was said about it, how it used to be, and its way out.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AtSign, Check, CornerDownLeft, Download, FileText, Globe, History as Clock, Lock, LockOpen, Pencil, PencilLine, Printer, Trash2, X } from 'lucide-react'
import { scan, version, versionsOf, type Note, type Page, type Space, type Version } from './space'
import { config, inPhone } from './config'
import { showTime } from './values'
import { Avatar } from './cells'
import { copyBody } from './templates'
import { takeOut } from './exchange'
import { Dialog, Menu, toast } from './ui'
import { ownWindow } from './tabs'

const Preview = lazy(() => import('./Editor').then(m => ({ default: m.Preview })))
export const LOOKS = { serif: 'Georgia,"Times New Roman",serif', mono: 'Consolas,ui-monospace,Menlo,monospace' }

/** The top part of a page's menu. */
export function PageLook({ space, p, close, history }: { space: Space; p: Page; close: () => void; history: () => void }) {
  const text = !Object.keys(p.views).length, tick = (label: string, key: 'wide' | 'small') => <label className="item"><input type="checkbox" className="check" checked={!!p[key]} onChange={e => space.set(p.id, { [key]: e.target.checked || undefined })} />{label}</label>
  return <>{text && <div className="fonts-3" role="group" aria-label="Font of this page">{([[undefined, 'Default'], ['serif', 'Serif'], ['mono', 'Mono']] as const).map(([k, n]) => <button key={n} aria-pressed={p.font === k} style={k && { fontFamily: LOOKS[k] }} onClick={() => space.set(p.id, { font: k })}><b>Ag</b>{n}</button>)}</div>}
    {text && tick('Small text', 'small')}{tick('Full width', 'wide')}
    {<button className="item" onClick={() => { space.set(p.id, { locked: !p.locked || undefined }); close() }}>{p.locked ? <LockOpen size={16} /> : <Lock size={16} />}{p.locked ? 'Unlock' : text ? 'Lock against changes' : 'Lock views and properties'}</button>}
    {text && p.kind !== 'template' && <button className="item" onClick={() => { close(); void import('./suggest').then(m => m.suggest(space, p, copyBody)).catch(e => toast(e.message)) }}><PencilLine size={16} />Suggest changes</button>}
    {text && <button className="item" onClick={() => { close(); history() }}><Clock size={16} />Page history</button>}</>
}
export function PageOut({ space, p, close, share, suggest }: { space: Space; p: Page; close: () => void; share: () => void; /** For those who can only look. */ suggest?: () => void }) {
  const isDb = Object.keys(p.views).length > 0
  return <>{space.readOnly && suggest && !isDb && <button className="item" onClick={() => { close(); suggest() }}><PencilLine size={16} />Suggest changes</button>}{!space.readOnly && p.kind !== 'template' && <button className="item" onClick={() => { close(); share() }}><Globe size={16} />Share with a link</button>}<button className="item" onClick={() => { close(); takeOut(space, p.id).then(l => l.length && toast(`${l.length} ${l.length === 1 ? 'file' : 'files'} could not be included: ${l.slice(0, 3).join(', ')}.`), e => toast(e.message)) }}><Download size={16} />Export as {isDb ? 'CSV' : 'Markdown'}</button>
    {!inPhone && <button className="item" onClick={() => { close(); setTimeout(print, 150) }}><Printer size={16} />Print or save as PDF</button>}</>
}
export function PageFacts({ space, p }: { space: Space; p: Page }) {
  const [n, setN] = useState<[number, number] | null>(null), who = (id?: string) => id && space.snap.people[id] ? ` by ${space.snap.people[id].name}` : '', text = !Object.keys(p.views).length
  useEffect(() => { if (!text) return; const o = space.openPage(p.id); let on = true; void o.ready.then(() => { const t = scan(o.doc.getXmlFragment('body'), true).text; if (on) setN([(t.match(/\S+/g) ?? []).length, [...t.replace(/\s/g, '')].length]) }); return () => { on = false; space.closePage(p.id) } }, [space, p.id, text])
  return <div className="facts">{n && <span>{n[0].toLocaleString()} {n[0] === 1 ? 'word' : 'words'}, {n[1].toLocaleString()} letters. {n[0] > 220 && `About ${Math.round(n[0] / 220)} minutes to read.`}</span>}<span>Made {showTime(p.created)}{who(p.by)}</span><span>Changed {showTime(p.updated)}{who(p.editor)}</span></div>
}

// ---------------------------------------------------------------- comments on a whole page
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Text with names and web addresses picked out. */
export function Said({ space, text }: { space: Space; text: string }) {
  const names = Object.values(space.snap.people).map(p => p.name).filter(Boolean).sort((a, b) => b.length - a.length).map(escape), re = new RegExp(`(${names.length ? `@(?:${names.join('|')})(?![\\p{L}\\p{N}])|` : ''}https?:\\/\\/[^\\s<>"]+)`, 'gu')
  return <>{text.split(re).map((t, i) => i % 2 ? t[0] === '@' ? <span key={i} className="mention still">{t}</span> : <a key={i} href={t} target="_blank" rel="noreferrer">{t}</a> : t)}</>
}
function Write({ space, value = '', save, label, stop }: { space: Space; value?: string; save: (t: string) => void; label: string; stop?: () => void }) {
  const [v, setV] = useState(value), box = useRef<HTMLTextAreaElement>(null), send = () => { if (v.trim()) { save(v.trim()); setV('') } }
  useEffect(() => { const t = box.current!; t.style.height = '0'; t.style.height = t.scrollHeight + 2 + 'px' }, [v]); useEffect(() => { if (stop) box.current?.focus() }, [])
  return <div className="write"><textarea ref={box} rows={1} aria-label={label} placeholder={label} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } if (e.key === 'Escape' && stop) { e.stopPropagation(); stop() } }} />
    <Menu className="ghost-btn" title="Mention someone" width={200} label={<AtSign size={16} />}>{close => Object.values(space.snap.people).map(p => <button key={p.id} className="item" onClick={() => { close(); setV(t => t + (t && !/\s$/.test(t) ? ' ' : '') + `@${p.name} `); setTimeout(() => box.current?.focus()) }}><Avatar p={p} />{p.name}</button>)}</Menu>
    {!!v.trim() && <button className="ghost-btn send" aria-label="Send" title="Send (Enter)" onClick={send}>{stop ? <Check size={16} /> : <CornerDownLeft size={16} />}</button>}</div>
}
export function Notes({ space, page, open }: { space: Space; page: string; open?: boolean }) {
  const list = space.snap.notes.filter(n => n.page === page), [edit, setEdit] = useState(''), off = space.readOnly; if (!list.length && (!open || off)) return null
  const mine = (n: Note) => !off && n.by === config.me?.id
  return <section className="notes" aria-label="Comments"><h4>Comments</h4>{list.map(n => { const p = space.snap.people[n.by]; return <div key={n.id} className="note"><Avatar p={p} /><div><div className="note-head"><b>{p?.name ?? 'Someone'}</b><span className="muted">{showTime(n.at)}{n.edited && ', edited'}</span>
    {mine(n) && edit !== n.id && <span className="note-acts"><button className="ghost-btn" aria-label="Edit comment" onClick={() => setEdit(n.id)}><Pencil size={14} /></button><button className="ghost-btn" aria-label="Delete comment" onClick={() => { space.edit(() => space.notes.delete(n.id)); toast('Comment deleted.', { label: 'Undo', run: () => space.edit(() => space.notes.set(n.id, n)) }) }}><Trash2 size={14} /></button></span>}</div>
    {edit === n.id ? <Write space={space} value={n.text} label="Edit comment" stop={() => setEdit('')} save={text => { space.edit(() => space.notes.set(n.id, { ...n, text, edited: Date.now() })); setEdit('') }} /> : <p><Said space={space} text={n.text} /></p>}</div></div> })}
    {!off && <div className="note"><Avatar p={space.snap.people[config.me?.id ?? '']} /><Write space={space} label="Add a comment" save={t => space.say(page, t)} /></div>}</section>
}

// ---------------------------------------------------------------- how a page used to be
export function PageHistory({ space, id, onClose }: { space: Space; id: string; onClose: () => void }) {
  const [keys, setKeys] = useState<string[] | null>(null), [at, setAt] = useState(''), [v, setV] = useState<Version | null>(null), [busy, setBusy] = useState(false), off = space.readOnly || space.snap.pages[id]?.locked
  useEffect(() => { void versionsOf(id).then(l => { setKeys(l); setAt(l[0] ?? '') }) }, [id])
  useEffect(() => { let on = true; setV(null); if (at) void version(at).then(x => on && setV(x ?? null)); return () => { on = false } }, [at])
  const days = new Map<string, string[]>(); for (const k of keys ?? []) { const d = new Date(Number(k.split('|')[1])).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); days.set(d, [...(days.get(d) ?? []), k]) }
  return <Dialog className="history" label="Page history" onClose={onClose}><nav><h2>Page history</h2>{[...days].map(([d, l]) => <div key={d}><h4>{d}</h4>{l.map(k => <button key={k} aria-current={k === at} onClick={() => setAt(k)}>{new Date(Number(k.split('|')[1])).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}{k === keys![0] && <span className="muted">Latest</span>}</button>)}</div>)}</nav>
    <div className="history-page"><div className="history-top">{v && <span className="muted">As it was {showTime(v.at)}{v.by && `, seen on ${v.by === config.me?.name ? 'your' : v.by + '’s'} device`}</span>}{v && at !== keys?.[0] && !off && <button className="btn" disabled={busy} onClick={async () => { setBusy(true); await space.restoreText(id, v.data); onClose(); toast('The older version is back. What was there before is in the history too.') }}>Bring this version back</button>}<button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div>
      {keys && !keys.length ? <p className="muted pad"><FileText size={16} /> There are no versions yet. They are kept as you write.</p> : v && <Suspense fallback={null}><Preview key={at} space={space} id={id} data={v.data} /></Suspense>}</div></Dialog>
}

// ---------------------------------------------------------------- keys
export const KEYS: [string, [string, string][]][] = [
  ['Getting around', [['Search, or run a command', 'Ctrl K'], ['Show or hide the sidebar', 'Ctrl \\'], ['New page', 'Ctrl Alt N'], ['Today’s journal', 'Ctrl Alt T'], ['Settings', 'Ctrl ,'], ['This list', 'Ctrl /'], ['Close a side panel or menu', 'Esc']]],
  ['Tabs', [['Open a page in a new tab', 'Ctrl, and click'], ...(ownWindow ? [['New tab', 'Ctrl T'], ['Close this tab', 'Ctrl W'], ['Next or last tab', 'Ctrl Tab, Ctrl Shift Tab'], ['Go to a tab by its place', 'Ctrl 1 to 9'], ['Reopen the tab you closed', 'Ctrl Shift T']] as [string, string][] : [])]],
  ['Writing', [['Any kind of block', '/'], ['Mention a person, page or date', '@'], ['Set a reminder', '@remind tomorrow 9am'], ['Link to a page', '[['], ['Emoji', ':'], ['Bold, italic, underline', 'Ctrl B, I, U'], ['Strike through', 'Ctrl Shift S'], ['Code', 'Ctrl E'], ['Add a link', 'Ctrl K, with text marked'], ['Move into or out of the block above', 'Tab, Shift Tab'], ['Undo, redo', 'Ctrl Z, Ctrl Shift Z']]],
  ['At the start of a line', [['Heading', '#, ##, ###'], ['Bullet list', '- and a space'], ['Numbered list', '1. and a space'], ['To-do', '[] and a space'], ['Quote', '> and a space'], ['Code block', '```'], ['Dividing line', '---']]],
  ['In a database', [['Pick several items', 'Ctrl or Shift, and click'], ['Copy picked items as cells', 'Ctrl C'], ['Paste cells from a spreadsheet', 'Ctrl V, in a cell'], ['Go from cell to cell', 'Arrow keys, Tab'], ['Delete picked items', 'Delete'], ['More for an item, view or page', 'Right-click']]],
]
export const Shortcuts = ({ onClose }: { onClose: () => void }) => <Dialog className="finder keys" label="Keyboard shortcuts" onClose={onClose}><div className="dialog-head"><h2>Keyboard shortcuts</h2><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div><div className="body">{KEYS.map(([h, l]) => <section key={h}><h3>{h}</h3><dl>{l.map(([what, k]) => <div key={what}><dt>{what}</dt><dd><kbd>{k}</kbd></dd></div>)}</dl></section>)}</div></Dialog>
