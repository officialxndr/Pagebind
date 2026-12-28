// A page to look at only: for visitors with a public link, and for a look at a template before using it.
import { lazy, Suspense } from 'react'
import { RowProps } from './cells'
import { CoverOf, Credit } from './covers'
import { Database, SubItems } from './Database'
import { LOOKS } from './page'
import { kids, useSnap, type Page, type Space } from './space'
import { Glyph, Icon, titleOf } from './ui'

const Editor = lazy(() => import('./Editor').then(m => ({ default: m.Editor })))
export const readingClass = (p: Page) => 'page ' + (p.kind === 'db' ? 'db' : p.kind) + (p.small ? ' small-text' : '') + (p.wide ? ' full' : '')
export function Reading({ space, id }: { space: Space; id: string }) {
  const snap = useSnap(space), p = snap.pages[id]; if (!p) return null
  const isDb = p.kind === 'db', db = p.kind === 'row' && p.parent ? snap.pages[p.parent] : undefined, inside = isDb ? [] : kids(snap, p.id).filter(k => !p.links?.includes(k.id))
  return <>{p.cover && <div className="cover-box"><CoverOf value={p.cover} y={p.coverY} /><Credit c={p.credit} /></div>}
    <div className={isDb ? 'wide' : 'col'} style={p.font && { '--font': LOOKS[p.font], fontFamily: LOOKS[p.font] } as React.CSSProperties}><div className={'head' + (p.cover ? ' has-cover' : '')}>{p.icon && <span className="big-icon"><Glyph icon={p.icon} /></span>}<h1 className="title">{titleOf(p)}</h1>{p.about && <p className="db-about">{p.about}</p>}</div>
      {db && <RowProps space={space} db={{ ...db, schema: Object.fromEntries(Object.entries(db.schema).filter(([, x]) => x.type !== 'button')) }} row={p} />}
      {p.kind === 'row' && <SubItems space={space} row={p} />}
      {isDb ? <Database space={space} id={id} /> : <Suspense fallback={<div className="editor-wait" />}><Editor space={space} id={id} /></Suspense>}
      {!!inside.length && <section className="refs"><h4>Inside this page</h4>{inside.map(x => <a key={x.id} href={`#/${space.id}/${x.id}`}><Icon page={x} size={17} />{titleOf(x)}</a>)}</section>}
    </div></>
}
