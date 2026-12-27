import { useContext, useEffect, useState } from 'react'
import * as Y from 'yjs'
import { createReactBlockSpec } from '@blocknote/react'
import { useSnap, type Page, type Space } from './space'
import { Here } from './here'
import { Glyph, titleOf } from './ui'

export interface Head { id: string; level: number; text: string }
/** The headings of a page, kept up to date as it changes. */
export function useHeads(space: Space, id: string): Head[] {
  const [list, setList] = useState<Head[]>([])
  useEffect(() => {
    const o = space.openPage(id), body = o.doc.getXmlFragment('body'); let last = '', timer: ReturnType<typeof setTimeout> | undefined
    const read = () => {
      const out: Head[] = []
      const walk = (n: any, box: string) => { if (n instanceof Y.XmlText) return; if (n instanceof Y.XmlElement) { if (n.nodeName === 'blockContainer') box = n.getAttribute('id') ?? ''; if (n.nodeName === 'heading') { let text = ''; const say = (x: any) => { if (x instanceof Y.XmlText) for (const d of x.toDelta()) { if (typeof d.insert === 'string') text += d.insert } else x.toArray().forEach(say) }; say(n); if (text.trim()) out.push({ id: box, level: Number(n.getAttribute('level') ?? 1), text: text.trim() }); return } } n.toArray().forEach((x: any) => walk(x, box)) }
      walk(body, ''); const now = JSON.stringify(out); if (now !== last) { last = now; setList(out) }
    }
    const soon = () => { clearTimeout(timer); timer = setTimeout(read, 200) }
    void o.ready.then(read); o.doc.on('update', soon)
    return () => { clearTimeout(timer); o.doc.off('update', soon); space.closePage(id) }
  }, [space, id])
  return list
}
const show = (e: React.MouseEvent, h: Head) => { const el = (e.currentTarget as HTMLElement).closest('.page')?.querySelector(`.bn-block-outer[data-id="${h.id}"]`); el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) }
const Lines = ({ heads }: { heads: Head[] }) => { const top = Math.min(...heads.map(h => h.level)); return <>{heads.map(h => <button key={h.id} type="button" style={{ paddingLeft: 8 + (h.level - top) * 14 }} onClick={e => show(e, h)}>{h.text}</button>)}</> }

/** Short lines at the edge of a long page that open into its headings. */
export function Outline({ space, id }: { space: Space; id: string }) {
  const heads = useHeads(space, id); if (heads.length < 3) return null
  return <nav className="outline" aria-label="On this page"><div tabIndex={0}><span className="ticks" aria-hidden="true">{heads.slice(0, 24).map(h => <i key={h.id} className={'l' + h.level} />)}</span><div className="outline-list"><Lines heads={heads} /></div></div></nav>
}
function Toc() { const { space, page } = useContext(Here), heads = useHeads(space, page); return heads.length ? <nav className="toc" aria-label="Contents" contentEditable={false}><Lines heads={heads} /></nav> : <p className="muted" contentEditable={false}>Headings you add to this page are listed here.</p> }
export const Contents = createReactBlockSpec({ type: 'contents', propSchema: {}, content: 'none' }, { render: () => <Toc /> })
function Path() {
  const { space, page } = useContext(Here), s = useSnap(space).pages, l: Page[] = []; for (let x = s[page]; x && l.length < 20 && !l.includes(x); x = s[x.parent ?? '']) l.unshift(x)
  return <nav className="crumbs path" aria-label="Where this page is" contentEditable={false}>{l.map((p, i) => <span key={p.id}>{i ? <i>/</i> : null}<a href={`#/${space.id}/${p.id}`}><Glyph icon={p.icon} /> {titleOf(p)}</a></span>)}</nav>
}
export const Trail = createReactBlockSpec({ type: 'trail', propSchema: {}, content: 'none' }, { render: () => <Path /> })
