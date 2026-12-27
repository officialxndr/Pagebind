// Suggested edits: a copy of a page is changed on the side, and whoever looks after the page takes or leaves each change.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, PencilLine, X } from 'lucide-react'
import { BlockNoteEditor } from '@blocknote/core'
import { yXmlFragmentToBlocks } from '@blocknote/core/yjs'
import * as Y from 'yjs'
import { call, config } from './config'
import { inTrash, type Page, type Space } from './space'
import { b64 } from './templates'
import { showTime } from './values'
import { Avatar } from './cells'
import { Dialog, go, titleOf, toast } from './ui'

export const draftsOf = (space: Space, page: string) => Object.values(space.snap.pages).filter(p => p.draft?.of === page && p.draft.sent && !inTrash(space.snap, p.id)).sort((a, b) => a.created - b.created)

export interface Change { id: string; how: 'new' | 'gone' | 'other'; was?: any; now?: any; /** Where a new block goes. */ after?: string; under?: string; before?: string }
interface Spot { b: any; up?: string; prev?: string; next?: string }
const lay = (l: any[], out = new Map<string, Spot>(), up?: string) => { l.forEach((b, i) => { out.set(b.id, { b, up, prev: l[i - 1]?.id, next: l[i + 1]?.id }); lay(b.children ?? [], out, b.id) }); return out }
const face = (b: any) => JSON.stringify([b.type, b.props, b.content ?? null])
const blank = (b: any) => b.type === 'paragraph' && !b.content?.length && !b.children?.length
/** What a copy changed, next to what the page says now. Both share their past, so later changes to the page itself are not taken for suggestions. */
export function changes(now: any[], then: any[], done: string[] = []): Change[] {
  const a = lay(now), b = lay(then), out: Change[] = [], skip = new Set(done)
  for (const [id, y] of b) { const x = a.get(id); if (skip.has(id)) continue
    if (!x) { if (!(y.up && !a.has(y.up)) && !blank(y.b)) out.push({ id, how: 'new', now: y.b, after: y.prev, before: y.next, under: y.up }) } // what is inside a new block comes with it
    else if (face(x.b) !== face(y.b)) out.push({ id, how: 'other', was: x.b, now: y.b }) }
  for (const [id, x] of a) if (!b.has(id) && !skip.has(id) && !(x.up && !b.has(x.up)) && !blank(x.b)) out.push({ id, how: 'gone', was: x.b })
  const place = new Map([...b.keys()].map((k, i) => [k, i])); let next = b.size + 1; for (const k of [...a.keys()].reverse()) { const at = place.get(k); if (at === undefined) place.set(k, next -= 0.0001); else next = at } // what is gone comes before what stood after it
  return out.sort((p, q) => place.get(p.id)! - place.get(q.id)!)
}
/** Make one suggested change to the page. */
export function take(ed: any, c: Change) {
  if (c.how === 'gone') { if (ed.getBlock(c.id)) ed.removeBlocks([c.id]); return }
  if (c.how === 'other') { if (ed.getBlock(c.id)) ed.updateBlock(c.id, { type: c.now.type, props: c.now.props, ...(c.now.content !== undefined && { content: c.now.content }) }); return }
  if (ed.getBlock(c.id)) return; const at = (id?: string) => !!id && !!ed.getBlock(id)
  if (at(c.after)) ed.insertBlocks([c.now], c.after, 'after'); else if (at(c.before)) ed.insertBlocks([c.now], c.before, 'before')
  else if (at(c.under)) { const p = ed.getBlock(c.under); ed.updateBlock(c.under, { children: [c.now, ...p.children] }) } else { const l = ed.document; ed.insertBlocks([c.now], l[l.length - 1].id, blank(l[l.length - 1]) ? 'before' : 'after') }
}

/** Words added, taken out and kept. */
export function words(a: string, b: string): [-1 | 0 | 1, string][] {
  const x = a.match(/\s+|[^\s]+/g) ?? [], y = b.match(/\s+|[^\s]+/g) ?? []; if (x.length * y.length > 400_000) return [[-1, a], [1, b]]
  const n = x.length, m = y.length, t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const out: [-1 | 0 | 1, string][] = [], put = (k: -1 | 0 | 1, s: string) => { const l = out.at(-1); if (l?.[0] === k) l[1] += s; else out.push([k, s]) }
  let i = 0, j = 0; while (i < n || j < m) if (i < n && j < m && x[i] === y[j]) { put(0, x[i++]); j++ } else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) put(-1, x[i++]); else put(1, y[j++])
  return out
}
const KIND: Record<string, string> = { paragraph: 'Text', heading: 'Heading', bulletListItem: 'List item', numberedListItem: 'List item', checkListItem: 'To-do', toggleListItem: 'Toggle', quote: 'Quote', callout: 'Callout', codeBlock: 'Code', image: 'Picture', video: 'Video', audio: 'Sound', file: 'File', table: 'Table', divider: 'Dividing line', database: 'Database', pageLink: 'Page', bookmark: 'Bookmark', embed: 'Embed', equation: 'Equation', columnList: 'Columns', tabList: 'Tabs', synced: 'Synced block', button: 'Button', contents: 'Table of contents' }
const read = (space: Space, b: any): string => {
  const line = (c: any): string => typeof c === 'string' ? c : Array.isArray(c) ? c.map(line).join('') : c?.type === 'mention' ? c.props.kind === 'page' ? titleOf(space.snap.pages[c.props.page]) : '@' + c.props.text : c?.type === 'math' ? c.props.tex : c?.type === 'tableContent' ? c.rows.map((r: any) => r.cells.map((x: any) => line(x.content ?? x)).join(' | ')).join('\n') : c?.text ?? line(c?.content ?? '')
  const p = b.props ?? {}; return [line(b.content ?? '') || (['database', 'pageLink'].includes(b.type) ? titleOf(space.snap.pages[p.page]) : p.title || p.name || p.caption || p.tex || p.url || ''), ...(b.children ?? []).map((c: any) => read(space, c))].filter(Boolean).join('\n')
}
function Shown({ space, c }: { space: Space; c: Change }) {
  const a = c.was ? read(space, c.was) : '', b = c.now ? read(space, c.now) : '', kind = (x: any) => KIND[x?.type] ?? 'Block', label = c.how === 'new' ? `${kind(c.now)} added` : c.how === 'gone' ? `${kind(c.was)} removed` : c.was.type !== c.now.type ? `${kind(c.was)} becomes ${kind(c.now).toLowerCase()}` : a === b ? c.was.type === 'checkListItem' && c.was.props.checked !== c.now.props.checked ? c.now.props.checked ? 'To-do ticked' : 'To-do unticked' : `${kind(c.now)} looks different` : `${kind(c.now)} changed`
  return <div className="change-text"><small>{label}</small><p>{c.how === 'other' && a === b ? a : words(a, b).map(([k, t], i) => k < 0 ? <del key={i}>{t}</del> : k ? <ins key={i}>{t}</ins> : <span key={i}>{t}</span>)}{!a && !b && <span className="muted">No text</span>}</p></div>
}

/** Start a copy to suggest changes in, or go on with the one already begun. */
export async function suggest(space: Space, p: Page, copy: (space: Space, from: string, to: string) => Promise<void>) {
  const me = config.me?.id ?? '', own = Object.values(space.snap.pages).find(x => x.draft?.of === p.id && x.by === me && !x.draft.sent && !inTrash(space.snap, x.id)); if (own) return go(space.id, own.id)
  const id = space.add({ parent: p.id, kind: 'synced', title: p.title, icon: p.icon, wide: p.wide, small: p.small, font: p.font, draft: { of: p.id } }); await copy(space, p.id, id); go(space.id, id)
}
/** Shown above the copy while it is being changed. */
export function DraftBar({ space, p }: { space: Space; p: Page }) {
  const of = p.draft!.of, name = titleOf(space.snap.pages[of]), mine = p.by === config.me?.id
  if (!mine) return <div className="notice calm"><PencilLine size={17} />{space.snap.people[p.by ?? '']?.name ?? 'Someone'} is suggesting changes to {name} here.<button className="link" onClick={() => go(space.id, of)}>Go to the page</button></div>
  return <div className="notice calm"><PencilLine size={17} /><span className="grow">You are suggesting changes to <b>{name}</b>. The page itself stays as it is until someone accepts them.</span>
    <button className="btn plain" onClick={() => { space.trash(p.id); go(space.id, of); toast('Your suggestions were thrown away.', { label: 'Undo', run: () => { space.restore(p.id); go(space.id, p.id) } }) }}>Discard</button><button className="btn" onClick={() => { space.set(p.id, { draft: { ...p.draft!, sent: Date.now() } }); go(space.id, of); toast('Your suggestions are ready to be looked at.') }}>Send</button></div>
}
/** Shown above a page that has suggestions waiting. */
export function Suggestions({ space, editor, id }: { space: Space; editor: any; id: string }) {
  const [open, setOpen] = useState(''), list = draftsOf(space, id), d = list.find(x => x.id === open); if (!list.length) return null
  return <>{list.map(x => <div key={x.id} className="suggested"><Avatar p={space.snap.people[x.by ?? '']} /><span className="grow"><b>{space.snap.people[x.by ?? '']?.name ?? 'Someone'}</b> suggested changes <span className="muted">{showTime(x.draft!.sent!)}</span></span><button className="btn plain" onClick={() => setOpen(x.id)}>Look at them</button></div>)}{d && <Review key={d.id} space={space} editor={editor} id={id} draft={d} onClose={() => setOpen('')} />}</>
}
function Review({ space, editor, id, draft, onClose }: { space: Space; editor: any; id: string; draft: Page; onClose: () => void }) {
  const [list, setList] = useState<Change[] | null>(null), [err, setErr] = useState(false), tool = useMemo(() => BlockNoteEditor.create({ schema: editor.schema }), [editor])
  useEffect(() => {
    let on = true; const a = space.openPage(id), b = space.openPage(draft.id)
    void Promise.all([a.ready, b.ready]).then(async () => {
      for (let i = 0; i < 60 && !b.doc.getXmlFragment('body').length; i++) await new Promise(r => setTimeout(r, 100)) // it may still be on its way from the server
      if (!on) return; if (!b.doc.getXmlFragment('body').length) return setErr(true)
      const both = new Y.Doc(); Y.applyUpdate(both, Y.encodeStateAsUpdate(a.doc)); Y.applyUpdate(both, Y.encodeStateAsUpdate(b.doc)); setList(changes(editor.document, yXmlFragmentToBlocks(tool as any, both.getXmlFragment('body')) as any[], draft.draft?.done))
    })
    return () => { on = false; space.closePage(id); space.closePage(draft.id) }
  }, [])
  const settle = (l: Change[], yes: boolean) => {
    if (yes) editor.transact(() => l.forEach(c => take(editor, c))); const ids = l.map(c => c.id), left = list!.filter(c => !ids.includes(c.id)), who = space.snap.people[draft.by ?? '']?.name ?? 'Someone'
    if (left.length) { space.set(draft.id, { draft: { ...draft.draft!, done: [...(draft.draft!.done ?? []), ...ids] } }); return setList(left) }
    space.trash(draft.id); onClose(); toast(`That was the last of ${who}’s suggestions.`)
  }
  const all = (yes: boolean) => settle(list!, yes), off = space.readOnly || space.snap.pages[id]?.locked
  return <Dialog className="finder review" label="Suggested changes" onClose={onClose}><div className="dialog-head"><h2>Suggested changes{list?.length ? <span className="muted"> {list.length}</span> : null}</h2><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div>
    <div className="body">{err ? <p className="muted">These suggestions have not reached this device yet. Try again once it is connected.</p> : !list ? null : !list.length ? <p className="muted">Nothing is different from the page as it is now.</p> : list.map(c => <div key={c.id} className="change"><Shown space={space} c={c} />{!off && <span className="change-acts"><button className="ghost-btn" aria-label="Leave this change out" title="Leave out" onClick={() => settle([c], false)}><X size={17} /></button><button className="ghost-btn yes" aria-label="Accept this change" title="Accept" onClick={() => settle([c], true)}><Check size={17} /></button></span>}</div>)}</div>
    {list && !off && <footer>{list.length ? <><button className="btn plain" onClick={() => all(false)}>Leave all out</button><button className="btn" onClick={() => all(true)}><Check size={16} />Accept all</button></> : <button className="btn" onClick={() => { space.trash(draft.id); onClose() }}>Done</button>}</footer>}{off && <p className="muted pad">{space.readOnly ? 'You can only look at this page.' : 'Unlock the page to accept these.'}</p>}</Dialog>
}

const Try = lazy(() => import('./Editor').then(m => ({ default: m.Try })))
/** For people who can only look: a copy to change, which the server puts beside the page for others to go through. */
export function SuggestAsViewer({ space, p, onClose }: { space: Space; p: Page; onClose: () => void }) {
  const [data, setData] = useState<Uint8Array | null>(null), text = useRef<(() => Uint8Array) | null>(null), [busy, setBusy] = useState(false), box = useRef<HTMLDivElement>(null)
  useEffect(() => { const o = space.openPage(p.id); let on = true; void o.ready.then(() => on && setData(Y.encodeStateAsUpdate(o.doc))); box.current?.focus(); return () => { on = false; space.closePage(p.id) } }, [])
  const send = async () => { setBusy(true); try { await call('POST', `spaces/${space.id}/suggest`, { page: p.id, text: b64(text.current!()) }); onClose(); toast('Your suggestions were sent.') } catch (e: any) { toast(e.message); setBusy(false) } }
  return createPortal(<div ref={box} tabIndex={-1} className="try" role="dialog" aria-modal="true" aria-label={`Suggest changes to ${titleOf(p)}`}><div className="notice calm"><PencilLine size={17} /><span className="grow">You are changing a copy of <b>{titleOf(p)}</b>. Send it, and someone who can edit decides what to take.</span><button className="btn plain" onClick={onClose}>Discard</button><button className="btn" disabled={busy || !data} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button></div>
    <div className="try-in"><div className="col"><h1 className="title">{titleOf(p)}</h1>{data && <Suspense fallback={null}><Try space={space} id={p.id} data={data} onReady={f => { text.current = f }} /></Suspense>}</div></div></div>, document.body)
}
