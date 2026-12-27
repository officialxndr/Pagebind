// Items one under another with their text, to read through like the front page of a paper.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { VP } from './Database'
import type { Page } from './space'
import { useTexts, pageState } from './local'
import { showTime, valueOf } from './values'
import { Avatar, Show } from './cells'
import { CoverOf } from './covers'
import { Here } from './here'
import { useSome } from './some'
import { Icon, openRow, titleOf } from './ui'

const Editor = lazy(() => import('./Editor').then(m => ({ default: m.Editor })))
export function Feed({ space, db, view, rows, props, add, ctl }: VP) {
  const { list, more } = useSome()('', rows)
  return <div className="feed">{!space.readOnly && <button className="feed-new" onClick={() => add()}><Plus size={16} />Write something new in {titleOf(db)}</button>}{list.map(r => <Entry key={r.id} {...{ space, db, view, props, ctl }} row={r} />)}{more}</div>
}
function Entry({ space, view, props, row, ctl }: Pick<VP, 'space' | 'db' | 'view' | 'props' | 'ctl'> & { row: Page }) {
  const box = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), [all, setAll] = useState(false), [long, setLong] = useState(false), by = space.snap.people[row.by ?? ''], shown = props.filter(p => p.type !== 'button' && valueOf(space.snap, row, p) !== undefined); useTexts()
  useEffect(() => { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { setNear(true); o.disconnect() } }, { rootMargin: '600px' }); o.observe(box.current!); return () => o.disconnect() }, [])
  useEffect(() => { const el = body.current?.firstElementChild; if (!near || !el) return; const o = new ResizeObserver(() => setLong(el.scrollHeight > 380)); o.observe(el); return () => o.disconnect() }, [near])
  const words = space.guest || !!pageState.get(row.id)?.text?.trim() || !!row.links?.length || !!row.rev
  return <article ref={box} data-row={row.id} className={'entry' + (ctl?.look(row) ?? '')} onContextMenu={e => ctl?.menu(e, row)}>
    {row.cover && view.card !== 'none' && <button className="entry-cover" tabIndex={-1} aria-hidden="true" onClick={() => openRow(space.id, row.id, view)}><CoverOf value={row.cover} y={row.coverY} /></button>}
    <header>{by && <Avatar p={by} />}<span className="muted">{by && <b>{by.name}</b>} {showTime(row.created)}</span></header>
    <button className="entry-name" onClick={() => openRow(space.id, row.id, view)}>{row.icon && <Icon page={row} size={22} />}{titleOf(row)}</button>
    {!!shown.length && <div className="card-props">{shown.map(p => <Show key={p.id} space={space} prop={p} row={row} />)}</div>}
    {words && <div ref={body} className={'entry-text' + (long && !all ? ' cut' : '')}><div>{near && <Here.Provider value={{ space, page: row.id, inside: [row.id], Nested: () => null }}><Suspense fallback={null}><Editor space={space} id={row.id} still /></Suspense></Here.Provider>}</div></div>}
    {long && <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : 'Read all of it'}</button>}</article>
}
