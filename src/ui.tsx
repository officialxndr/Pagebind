import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Database as DbIcon, FileText } from 'lucide-react'
import { config, inApp, setConfig } from './config'
import type { Page, Space } from './space'
import { isPicture } from './picture'
import { openTab, wantsTab } from './tabs'

/** The address of a page, or of one block in it. The desktop app's own address means nothing elsewhere, so there it is the server's. */
export const linkTo = (space: string, page: string, block?: string) => `${inApp && config.server ? config.server.url : location.href.replace(/[?#].*/, '')}#/${space}/${page}${block ? '//' + block : ''}`
/** What a link points to, if that is a page in a space this device has. */
export const ownLink = (url: string) => { const m = /#\/([\w-]+)\/([\w-]+)(?:\/([\w-]*)(?:\/([\w-]+))?)?$/.exec(url); return m && config.spaces.some(s => s.id === m[1]) ? { space: m[1], page: m[3] || m[2], block: m[4], hash: url.slice(url.lastIndexOf('#')) } : null }
/** Follow a link: pages open here, the rest in the browser. */
export const follow = (url: string) => { const own = ownLink(url); if (own) wantsTab() ? openTab(own.hash, false) : location.hash = own.hash; else window.open(url, '_blank', 'noreferrer') }
/** Spaces that are only being tried, such as a template's preview: going to one of their pages shows it there. */
export const visits = new Map<string, (page: string) => void>()
export const go = (space: string, page?: string) => { if (visits.has(space)) { if (page) visits.get(space)!(page); return } const to = page ? `/${space}/${page}` : `/${space}`; if (page && wantsTab()) openTab('#' + to, false); else location.hash = to }
/** Open a database row beside the page it was opened from, or by itself where there is no room. */
export const openRow = (space: string, id: string, view?: { open?: 'page' | 'centre' }) => {
  if (visits.has(space)) return go(space, id)
  const at = location.hash.split('/')[2]
  if (view?.open === 'page' || innerWidth < 760 || !at || at === id || at === 'new' || wantsTab()) go(space, id); else { const centre = view?.open === 'centre' || undefined; if (view && centre !== config.centre) setConfig({ centre }); location.hash = `/${space}/${at}/${id}` }
}
export const closePeek = () => { const [, s, p, k] = location.hash.split('/'); if (k) go(s, p) }
/** A thin edge that changes a width while it is dragged. */
export function Resizer({ from, get, set, min, max, label, reset }: { from: 'left' | 'right'; get: () => number; set: (w: number, done: boolean) => void; min: number; max: () => number; label: string; reset?: () => void }) {
  const fit = (w: number) => Math.round(Math.max(min, Math.min(max(), w)))
  return <span className={'resizer ' + from} role="separator" aria-orientation="vertical" aria-label={label} aria-valuemin={min} aria-valuenow={min} onFocus={e => { e.currentTarget.setAttribute('aria-valuenow', String(fit(get()))); e.currentTarget.setAttribute('aria-valuemax', String(Math.round(max()))) }} tabIndex={0} onDoubleClick={reset} onClick={e => e.stopPropagation()}
    onKeyDown={e => { const d = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0; if (d) { e.preventDefault(); const w = fit(get() + (from === 'right' ? d : -d)); set(w, true); e.currentTarget.setAttribute('aria-valuenow', String(w)) } }}
    onPointerDown={e => { if (e.button) return; e.preventDefault(); e.stopPropagation(); const x = e.clientX, w = get(), el = e.currentTarget; let last = w, moved = false; el.setPointerCapture(e.pointerId); el.classList.add('on')
      const move = (m: PointerEvent) => { moved = true; set(last = fit(w + (from === 'right' ? m.clientX - x : x - m.clientX)), false) }, up = () => { el.classList.remove('on'); el.removeEventListener('pointermove', move); el.removeEventListener('lostpointercapture', up); if (moved) set(last, true) }
      el.addEventListener('pointermove', move); el.addEventListener('lostpointercapture', up) }} />
}
const gone = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.visibility = 'hidden' } // offline, or it moved
export const Icon = ({ page, size = 18 }: { page?: Page; size?: number }) => page?.icon ? isPicture(page.icon) ? <img className="icon-pic" src={page.icon} width={size} height={size} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={gone} /> : <span className="emoji" aria-hidden="true" style={{ fontSize: size * 0.95, width: size }}>{page.icon}</span> : page?.kind === 'db' ? <DbIcon size={size} /> : <FileText size={size} />
/** An icon in running text. */
export const Glyph = ({ icon }: { icon?: string }) => isPicture(icon) ? <img className="icon-pic in-text" src={icon} alt="" referrerPolicy="no-referrer" draggable={false} onError={gone} /> : <>{icon}</>
export const titleOf = (p?: Page) => p?.title || 'Untitled'

/** Fields save as they are left, but one that vanishes with its panel is never left. So it is left first. */
const leave = (within: string | Element) => { const a = document.activeElement as HTMLElement | null; if (a?.matches('input,textarea') && (typeof within === 'string' ? a.closest(within) : within.contains(a))) a.blur() }
// Safari does not move out of a field when a button is pressed, so what was typed would not be saved.
if (typeof document !== 'undefined') addEventListener('mousedown', e => { const a = document.activeElement as HTMLElement | null, b = (e.target as Element).closest?.('button,[role=button],a'); if (b && !e.defaultPrevented && a?.matches('input,textarea') && !b.contains(a)) a.blur() })
if (typeof document !== 'undefined') for (const k of ['hashchange', 'pagehide']) addEventListener(k, () => { const a = document.activeElement as HTMLElement | null; if (a?.matches('input,textarea')) a.blur() }, true) // going back, or closing the app, in the middle of a field
/** A finger put down beside a panel only closes it. What lies under the finger is left alone. */
function swallow() { const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); done() }, done = () => { removeEventListener('click', stop, true); clearTimeout(t); removeEventListener('pointercancel', done, true) }, t = setTimeout(done, 700); addEventListener('click', stop, true); addEventListener('pointercancel', done, true) }
/** Pulling a sheet down closes it, but only from its very top, so that a long one can still be scrolled. */
function pull(e: React.TouchEvent, el: HTMLElement, close: () => void) {
  const t = e.target as HTMLElement, y = e.touches[0].clientY; if (e.touches.length > 1 || el.scrollTop > 0 || t.closest('input,textarea,select,[data-drop],[draggable=true],.leaflet-container') || t.closest('.pop') !== el) return
  for (let x: HTMLElement | null = t; x && x !== el; x = x.parentElement) if (x.scrollTop > 0) return
  let d = 0; const from = Date.now()
  const move = (m: TouchEvent) => { d = el.scrollTop > 0 ? 0 : Math.max(0, m.touches[0].clientY - y - 8); el.style.transition = 'none'; el.style.transform = d ? `translateY(${d}px)` : '' }
  const up = () => { el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up); if (d > 110 || d > 30 && d / (Date.now() - from) > 0.5) close(); else { el.style.transition = 'transform .18s'; el.style.transform = '' } }
  el.addEventListener('touchmove', move, { passive: true }); el.addEventListener('touchend', up); el.addEventListener('touchcancel', up)
}
/** A small floating panel anchored to a button. */
export function Pop({ at, onClose, children, width = 240 }: { at: HTMLElement | DOMRect; onClose: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null), back = useRef(document.activeElement as HTMLElement | null), [sheet] = useState(() => innerWidth <= 760) // on a phone it rises from the bottom edge
  const [pos, setPos] = useState({ left: -999, top: 0 })
  useLayoutEffect(() => {
    if (sheet) return
    const place = () => {
      const r = at instanceof HTMLElement ? at.getBoundingClientRect() : at, el = ref.current; if (!el) return
      const w = el.offsetWidth, h = el.offsetHeight
      setPos({ left: Math.max(8, Math.min(r.left, innerWidth - w - 8)), top: r.bottom + 4 + h > innerHeight - 8 && r.top - h - 4 > 8 ? Math.min(r.top - h - 4, innerHeight - h - 8) : Math.max(8, Math.min(r.bottom + 4, innerHeight - h - 8)) })
    }
    place()
    const o = new ResizeObserver(place); o.observe(ref.current!)
    return () => o.disconnect()
  }, [at])
  const close = useRef(onClose); close.current = () => { if (ref.current) leave(ref.current); onClose() }
  useEffect(() => {
    const down = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!ref.current?.contains(t) && !(t.closest?.('.pop') && document.querySelectorAll('.pop').length > 1 && ref.current !== [...document.querySelectorAll('.pop')].at(-1))) { if (e.pointerType === 'touch' && !t.closest?.('.pop')) swallow(); close.current() } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && ref.current === [...document.querySelectorAll('.pop')].at(-1)) { e.stopPropagation(); e.preventDefault(); close.current(); back.current?.focus() } }
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key, true)
    if (!ref.current?.contains(document.activeElement)) (sheet ? ref.current : ref.current?.querySelector<HTMLElement>('input,button,select'))?.focus({ preventScroll: true })
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true) }
  }, [])
  return createPortal(<div ref={ref} className={'pop' + (sheet ? ' sheet' : '')} tabIndex={sheet ? -1 : undefined} style={sheet ? undefined : { ...pos, width }} onTouchStart={sheet ? e => pull(e, ref.current!, () => close.current()) : undefined}>{sheet && <div className="sheet-top" />}{children}</div>, (at instanceof HTMLElement && at.closest('dialog')) || document.body) // a modal dialog covers everything outside it
}
/** A button that opens a panel. */
export function Menu({ label, className, children, title, width, right }: { /** Open on a right click too. */ right?: boolean; label: ReactNode; className?: string; title?: string; width?: number; children: (close: () => void) => ReactNode }) {
  const [at, setAt] = useState<HTMLElement | null>(null), shut = () => { leave('.pop'); setAt(null) }
  return <><button type="button" className={className} title={title} aria-label={title} aria-expanded={!!at} onClick={e => { e.stopPropagation(); if (at) shut(); else setAt(e.currentTarget) }} onContextMenu={right ? e => { e.preventDefault(); e.stopPropagation(); setAt(e.currentTarget) } : undefined}>{label}</button>{at && <Pop at={at} width={width} onClose={() => setAt(null)}>{children(shut)}</Pop>}</>
}
// ---- one menu at the pointer, for right clicks anywhere
let shown: { at: DOMRect; width: number; draw: (close: () => void) => ReactNode; n: number } | null = null
const watching = new Set<() => void>(), show = (s: typeof shown) => { shown = s; watching.forEach(f => f()) }
export function rightClick(e: React.MouseEvent | MouseEvent, width: number, draw: (close: () => void) => ReactNode) {
  e.preventDefault(); e.stopPropagation()
  const n = 'nativeEvent' in e ? e.nativeEvent : e; if (e.type === 'contextmenu' && (n as PointerEvent).pointerType === 'touch' && (e.target as HTMLElement).closest('.card,.event,.node')) return // there, holding a finger down drags
  const r = ((e.currentTarget instanceof Element ? e.currentTarget : e.target) as HTMLElement).getBoundingClientRect(), keys = !e.clientX && !e.clientY
  show({ at: keys ? r : new DOMRect(e.clientX, e.clientY - 4, 0, 0), width, draw, n: (shown?.n ?? 0) + 1 })
}
export function RightClickMenu() {
  const s = useSyncExternalStore(f => (watching.add(f), () => void watching.delete(f)), () => shown)
  useEffect(() => { const f = () => show(null); addEventListener('hashchange', f); return () => { removeEventListener('hashchange', f); f() } }, [])
  return s && <Pop key={s.n} at={s.at} width={s.width} onClose={() => show(null)}>{s.draw(() => { leave('.pop'); show(null) })}</Pop>
}
export function Dialog({ onClose, children, className = '', label }: { onClose: () => void; children: ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className={className} aria-label={label} onCancel={e => { e.preventDefault(); if (e.target === ref.current) { leave(ref.current!); onClose() } }} onPointerDown={e => { if (e.target === ref.current) { leave(ref.current!); onClose() } }}>{children}</dialog>
}
const fits = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content') // the box grows by itself
/** Text that saves as you type but never fights the cursor when a change arrives from another device. */
export function TextField({ value, onSave, live, shown, tall, ...rest }: { value: string; onSave: (v: string) => void; live?: boolean; /** Long text goes on to more lines. Shift and Enter makes a new one. */ tall?: boolean; /** How it reads while not being edited. */ shown?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [v, setV] = useState(value), busy = useRef(false), [on, setOn] = useState(false)
  useEffect(() => { if (!busy.current) setV(value) }, [value])
  const box = useRef<HTMLTextAreaElement>(null); useLayoutEffect(() => { const t = box.current; if (t && !fits) { t.style.height = '0'; t.style.height = t.scrollHeight + 'px' } }, [v])
  if (tall) return <textarea {...rest as any} ref={box} rows={1} value={v} onFocus={() => { busy.current = true }} onChange={e => { setV(e.target.value); if (live) onSave(e.target.value) }} onBlur={() => { busy.current = false; if (v !== value) onSave(v) }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur() } }} />
  return <input {...rest} value={shown !== undefined && !on ? shown : v} onFocus={e => { busy.current = true; setOn(true); rest.onFocus?.(e) }} onChange={e => { setV(e.target.value); if (live) onSave(e.target.value) }}
    onBlur={e => { busy.current = false; setOn(false); if (v !== value) onSave(v); rest.onBlur?.(e) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); rest.onKeyDown?.(e) }} />
}

/**
 * Drag with a mouse, or with touch after a short hold. Targets are elements with a data-drop attribute.
 * Pointer events are used in place of HTML drag and drop, which does not work on phones.
 */
export function startDrag(e: React.PointerEvent, over: (el: HTMLElement | null, y: number, x: number, done?: boolean) => void, drop: (el: HTMLElement, y: number, x: number) => void, label?: string) {
  if (e.button) return
  const el = e.currentTarget as HTMLElement, x0 = e.clientX, y0 = e.clientY, touch = e.pointerType === 'touch'
  let on = false, ghost: HTMLElement | null = null, x = x0, y = y0
  const begin = () => { on = true; if (label === undefined) { ghost = el.cloneNode(true) as HTMLElement; ghost.style.width = el.offsetWidth + 'px' } else { ghost = document.createElement('div'); ghost.className = 'ghost-label'; ghost.textContent = label } ghost.className += ' ghost'; document.body.append(ghost); el.classList.add('dragging'); move() }
  const target = () => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-drop]') ?? null
  const share = (t: HTMLElement) => { const r = t.getBoundingClientRect(); return [(y - r.top) / r.height, (x - r.left) / r.width] as const }
  const move = () => { if (ghost) ghost.style.transform = `translate(${x + 8}px,${y + 8}px)`; const t = target(); over(t, ...(t ? share(t) : [0, 0] as const)) }
  const hold = touch ? setTimeout(begin, 280) : undefined
  const pm = (ev: PointerEvent) => { x = ev.clientX; y = ev.clientY; if (!on) { if (Math.hypot(x - x0, y - y0) > 6) { if (touch) return end(); begin() } } else move() }
  const tm = (ev: TouchEvent) => { if (on) ev.preventDefault() }
  const click = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault() }
  const end = (ev?: Event) => {
    clearTimeout(hold); ghost?.remove(); el.classList.remove('dragging')
    removeEventListener('pointermove', pm); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('touchmove', tm)
    if (on) { addEventListener('click', click, { capture: true, once: true }); setTimeout(() => removeEventListener('click', click, true), 0); const t = ev?.type === 'pointerup' ? target() : null; over(null, 0, 0, true); if (t) drop(t, ...share(t)) }
  }
  addEventListener('pointermove', pm); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('touchmove', tm, { passive: false })
}

let toastTimer: ReturnType<typeof setTimeout>, toastHome: ReturnType<typeof setInterval>
export function toast(msg: string, ...acts: { label: string; run: () => void }[]) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastTimer); clearInterval(toastHome)
  const off = () => { clearTimeout(toastTimer); clearInterval(toastHome); d.remove() }, d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.append(msg)
  for (const act of acts) { const b = document.createElement('button'); b.textContent = act.label; b.onclick = () => { act.run(); off() }; d.append(b) }
  // Nothing outside an open dialog can be pressed, so its buttons have to be in there. If the dialog closes first, it moves out.
  const place = () => { ([...document.querySelectorAll('dialog:modal')].at(-1) ?? document.body).append(d); d.showPopover() }
  d.popover = 'manual'; place(); if (acts.length) toastHome = setInterval(() => { if (!d.isConnected) place() }, 60); else if (d.parentElement !== document.body) { document.body.append(d); d.showPopover() }
  toastTimer = setTimeout(off, 6000)
}
/** Open a page that was just made, ready to type its title. Someone who is already writing in it is left alone. */
export function goNew(space: string, page: string) {
  go(space, page); const end = Date.now() + 3000
  const look = () => { const t = document.querySelector<HTMLElement>(`.main .title[data-page="${page}"]`); if (t) { if (!t.closest('.page')!.contains(document.activeElement)) t.focus() } else if (Date.now() < end) setTimeout(look, 15) }; look()
}
export const trashPage = (s: Space, id: string) => { const t = titleOf(s.snap.pages[id]); s.trash(id); toast(`“${t}” moved to trash.`, { label: 'Undo', run: () => s.restore(id) }) }

export const COVERS = ['hills', 'dusk', 'sea', 'forest', 'blocks', 'paper']
const C: Record<string, string[]> = { hills: ['#c9dcf7', '#a7c4a0', '#7ba37a', '#2f4a4c', '#ffe2a0'], dusk: ['#f7c6b4', '#c98a9b', '#7c5a86', '#372b4d', '#ffe9c9'], sea: ['#d4eef0', '#8cc7cf', '#3f8f9f', '#1b4b5a', '#fff3cf'], forest: ['#e4ead2', '#a9bd84', '#5f7f4e', '#24402f', '#f6e3a1'] }
export function Cover({ kind }: { kind: string }) {
  if (kind === 'blocks') return <svg className="cover" viewBox="0 0 1200 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#f3d9c6" d="M0 0h1200v260H0z" /><path fill="#d9684a" d="M0 90h260v170H0z" /><path fill="#f0b43c" d="M260 0h220v130H260z" /><path fill="#2f5d8a" d="M480 130h340v130H480z" /><circle cx="940" cy="110" r="110" fill="#8fb7a5" /><path fill="#d9684a" d="M1010 180h190v80h-190z" /></svg>
  if (kind === 'paper') return <svg className="cover" viewBox="0 0 1200 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#dfe3ea" d="M0 0h1200v260H0z" /><path fill="#cfd5df" d="M0 260L520 0h680L430 260z" /><path fill="#bcc4d1" d="M760 260L1200 40v220z" /></svg>
  const c = C[kind] ?? C.hills
  return <svg className="cover" viewBox="0 0 1200 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path fill={c[0]} d="M0 0h1200v260H0z" /><circle cx="905" cy="78" r="42" fill={c[4]} /><path fill={c[1]} d="M0 170Q170 80 360 145T760 120T1200 135V260H0z" /><path fill={c[2]} d="M0 210Q300 172 620 198T1200 182V260H0z" /><g fill={c[3]}><path d="M190 212V95q0-58 34-58t34 58v117z" /><path d="M262 215v-78q0-42 26-42t26 42v78z" /><path d="M985 205V82q0-62 38-62t38 62v123z" /></g>{kind === 'hills' && <g><path fill="#a7c4a0" d="M430 238h400l70 16H400z" /><path fill="#2f4a4c" d="M440 118L770 88v15L440 133z" /><path fill="#b9774a" d="M462 131l188-17v132H462z" /><path fill="#3f5b5c" d="M650 114l102-9v129l-102 12z" /><path fill="#ffe2a0" d="M490 148l84-7v102h-84zM596 158h34v34h-34z" /><path d="M532 144v100M490 194h84" stroke="#b9774a" strokeWidth="5" /></g>}</svg>
}
