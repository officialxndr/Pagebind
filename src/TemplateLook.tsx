// What a template looks like: small pictures for the gallery, and the whole thing to look around in.
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { Reading, readingClass } from './Reading'
import { useSnap, type Space } from './space'
import { trial } from './templates'
import { titleOf, visits } from './ui'

/** One template that can be looked at. make: puts it into a space and gives back its first page. */
export interface Sample { key: string; name: string; make: (s: Space) => Promise<string> | string }
interface Tried { space: Space; root: string }
const tried = new Map<string, Promise<Tried>>(), shots = new Map<string, HTMLElement>(), near = new Set<string>(), KEEP = 120
/** There are hundreds of templates, so only the latest are kept in memory. */
const trim = (m: Map<string, unknown>, most: number) => { for (const k of m.keys()) { if (m.size <= most) return; if (!near.has(k)) m.delete(k) } }
const attempt = (s: Sample) => { let t = tried.get(s.key); if (!t) { tried.set(s.key, t = trial(s.make)); t.catch(() => tried.delete(s.key)) } return t }
/** The ready-made ones never change while the app is open. The others may have. */
export const freshen = () => { for (const m of [tried, shots]) for (const k of m.keys()) if (!k.startsWith('ready:')) m.delete(k) }

const WIDE = 940
/** Draws each template that is in view once, out of sight, and keeps a still copy. One at a time, so the gallery stays smooth. */
export function Studio({ list, onShot }: { list: Sample[]; onShot: () => void }) {
  const [skip] = useState(() => new Set<string>()), [, again] = useState(0), next = list.find(s => near.has(s.key) && !shots.has(s.key) && !skip.has(s.key)), [t, setT] = useState<(Tried & { key: string }) | null>(null), box = useRef<HTMLDivElement>(null)
  useEffect(() => { const f = () => again(n => n + 1); moved.add(f); f(); return () => void moved.delete(f) }, [])
  useEffect(() => { let live = true; if (next) attempt(next).then(x => live && setT({ ...x, key: next.key }), () => { if (live) { skip.add(next.key); again(n => n + 1) } }); return () => { live = false } }, [next?.key])
  useEffect(() => {
    if (!t || t.key !== next?.key) return
    const start = Date.now(); let size = -1, same = 0
    const timer = setInterval(() => { // finished once it has stopped growing
      const el = box.current; if (!el) return; const n = el.getElementsByTagName('*').length, busy = !!el.querySelector('.editor-wait') || [...el.querySelectorAll('img')].some(i => !i.complete)
      same = !busy && n === size ? same + 1 : 0; size = n
      if (same < 2 && Date.now() - start < 4000) return
      clearInterval(timer); shots.set(t.key, el.firstElementChild!.cloneNode(true) as HTMLElement); trim(shots, KEEP); trim(tried, 10); setT(null); onShot(); again(n => n + 1)
    }, 60)
    return () => clearInterval(timer)
  }, [t, next?.key])
  return <div className="tstage" ref={box} aria-hidden="true" inert style={{ width: WIDE }}>{t && t.key === next?.key && <article key={t.key} className={readingClass(t.space.snap.pages[t.root])}><Reading space={t.space} id={t.root} /></article>}</div>
}
const moved = new Set<() => void>()
export function Shot({ of, wait }: { of: string; wait: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), [close, setClose] = useState(false), shot = close ? shots.get(of) : undefined
  useEffect(() => { const o = new IntersectionObserver(l => { const c = l.at(-1)!.isIntersecting; if (c) near.add(of); else near.delete(of); setClose(c); moved.forEach(f => f()) }, { rootMargin: '300px' }); o.observe(frame.current!); return () => { o.disconnect(); near.delete(of) } }, [of])
  useEffect(() => {
    const el = box.current; if (!el || !shot) return
    const copy = shot.cloneNode(true) as HTMLElement, fit = () => { copy.style.transform = `scale(${el.clientWidth / WIDE})` }, o = new ResizeObserver(fit); copy.style.width = WIDE + 'px'; fit(); el.replaceChildren(copy); o.observe(el)
    return () => { o.disconnect(); el.replaceChildren() }
  }, [shot])
  return <div className="tshot" ref={frame} aria-hidden="true" inert>{shot ? <div ref={box} /> : <span className="ticon">{wait}</span>}</div>
}

/** The whole template, to click around in. Nothing of it is kept. */
export function TemplateLook({ of, about, busy, onUse, onBack, onClose }: { of: Sample; about: string; busy: boolean; onUse: () => void; onBack: () => void; onClose: () => void }) {
  const [t, setT] = useState<Tried | null>(null), [err, setErr] = useState('')
  useEffect(() => { let live = true; attempt(of).then(x => live && setT(x), e => live && setErr(e.message)); return () => { live = false } }, [of.key])
  return <><div className="dialog-head look-head"><button className="ghost-btn" aria-label="All templates" title="All templates" autoFocus onClick={onBack}><ArrowLeft size={19} /></button><div><h2>{of.name}</h2><p className="muted">{about}</p></div><button className="btn" disabled={busy || !!err} onClick={onUse}>{busy ? 'Making your copy…' : 'Use this template'}</button><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div>
    {err ? <p className="error body">{err}</p> : t ? <Around t={t} /> : <div className="tlook" />}</>
}
function Around({ t }: { t: Tried }) {
  const [id, setId] = useState(t.root), snap = useSnap(t.space), p = snap.pages[id] ?? snap.pages[t.root], pane = useRef<HTMLDivElement>(null)
  useEffect(() => { visits.set(t.space.id, page => setId(page.split('/')[0])); return () => void visits.delete(t.space.id) }, [t])
  useEffect(() => { void pane.current?.scrollTo(0, 0) }, [id])
  // Links inside it must not lead the app itself away.
  const link = (e: React.MouseEvent) => { const a = (e.target as Element).closest('a[href*="#/"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); const [, , page] = a.getAttribute('href')!.split('#')[1].split('/'); if (snap.pages[page]) setId(page) }
  return <div className="tlook" ref={pane} role="region" aria-label="Preview" tabIndex={0} onClickCapture={link}>{p.id !== t.root && <button className="link tback" onClick={() => setId(t.root)}><ArrowLeft size={15} />Back to {titleOf(snap.pages[t.root])}</button>}<article key={p.id} className={readingClass(p)}><Reading space={t.space} id={p.id} /></article></div>
}
