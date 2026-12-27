import { useEffect, useMemo, useRef } from 'react'
import { X } from 'lucide-react'
import { inTrash, useSnap, type Space } from './space'
import { Dialog, go, titleOf } from './ui'

interface Dot { id: string; name: string; x: number; y: number; vx: number; vy: number; r: number; db: boolean }
/** Every page as a dot, with lines for links and for what sits inside what. */
export function Graph({ space, at, onClose }: { space: Space; at?: string; onClose: () => void }) {
  const snap = useSnap(space), canvas = useRef<HTMLCanvasElement>(null)
  const { dots, lines, more } = useMemo(() => {
    const all = Object.values(snap.pages).filter(p => ['page', 'db', 'row'].includes(p.kind) && !inTrash(snap, p.id)), live = new Set(all.map(p => p.id)), linked = new Set<string>(), pairs = new Map<string, [string, string, boolean]>()
    const through = (l: string[] = []) => l.flatMap(i => snap.pages[i]?.kind === 'synced' ? snap.pages[i].links ?? [] : i)
    for (const p of all) { for (const l of through(p.links)) if (live.has(l) && l !== p.id) { pairs.set(p.id + l, [p.id, l, true]); linked.add(p.id); linked.add(l) } if (p.parent && live.has(p.parent) && !pairs.has(p.parent + p.id)) pairs.set(p.parent + p.id, [p.parent, p.id, false]) }
    const keep = all.filter(p => p.kind !== 'row' || linked.has(p.id) || p.id === at).sort((a, b) => +linked.has(b.id) - +linked.has(a.id) || b.updated - a.updated).slice(0, 350), on = new Set(keep.map(p => p.id)), lines = [...pairs.values()].filter(([a, b]) => on.has(a) && on.has(b)), deg = new Map<string, number>()
    for (const [a, b] of lines) { deg.set(a, (deg.get(a) ?? 0) + 1); deg.set(b, (deg.get(b) ?? 0) + 1) }
    return { lines, more: all.length - keep.length, dots: keep.map((p, i): Dot => ({ id: p.id, name: titleOf(p), db: p.kind === 'db', r: 4 + Math.min(9, Math.sqrt(deg.get(p.id) ?? 0) * 2), x: Math.cos(i * 2.4) * 18 * Math.sqrt(i), y: Math.sin(i * 2.4) * 18 * Math.sqrt(i), vx: 0, vy: 0 })) }
  }, []) // a picture of the moment it was opened
  useEffect(() => {
    const el = canvas.current!, g = el.getContext('2d')!, by = new Map(dots.map(d => [d.id, d])), links = lines.map(([a, b, l]) => [by.get(a)!, by.get(b)!, l] as const), near = new Map<string, Set<string>>(); for (const [a, b] of links) { near.set(a.id, (near.get(a.id) ?? new Set()).add(b.id)); near.set(b.id, (near.get(b.id) ?? new Set()).add(a.id)) }
    let heat = 1, zoom = 1, ox = 0, oy = 0, hover: Dot | null = null, held: Dot | null = null, frame = 0, moved = 0, px = 0, py = 0, fitted = false, touched = false
    const css = getComputedStyle(el), color = { ink: css.getPropertyValue('--ink'), mut: css.getPropertyValue('--mut'), line: css.getPropertyValue('--line'), acc: css.getPropertyValue('--acc'), bg: css.getPropertyValue('--panel') }, font = css.fontFamily
    const step = () => {
      for (let i = 0; i < dots.length; i++) { const a = dots[i]; for (let j = i + 1; j < dots.length; j++) { const b = dots[j]; let dx = a.x - b.x, dy = a.y - b.y, d = dx * dx + dy * dy; if (d > 90_000) continue; if (d < 1) { dx = (i % 7) - 3; dy = (j % 5) - 2; d = 9 } const f = 1100 / d / Math.sqrt(d) * heat; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f } a.vx -= a.x * 0.006 * heat; a.vy -= a.y * 0.006 * heat }
      for (const [a, b] of links) { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 70) / d * 0.05 * heat; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f }
      for (const d of dots) { if (d !== held) { d.x += d.vx; d.y += d.vy } d.vx *= 0.6; d.vy *= 0.6 }
      heat *= 0.985
    }
    const fit = () => { const w = el.clientWidth, h = el.clientHeight, xs = dots.map(d => d.x), ys = dots.map(d => d.y); if (!xs.length) return; const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys); zoom = Math.min(1.8, (w - 160) / Math.max(1, r - l), (h - 110) / Math.max(1, b - t)); ox = -(l + r) / 2 * zoom; oy = -(t + b) / 2 * zoom }
    const draw = () => {
      const w = el.clientWidth, h = el.clientHeight, dpr = devicePixelRatio || 1; if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr) }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.translate(w / 2 + ox, h / 2 + oy); g.scale(zoom, zoom)
      const lit = hover && near.get(hover.id), dim = (id: string) => !!hover && hover.id !== id && !lit?.has(id)
      for (const [a, b, link] of links) { const on = hover && (a === hover || b === hover); g.globalAlpha = hover && !on ? 0.25 : 1; g.strokeStyle = on ? color.acc : link ? color.mut : color.line; g.lineWidth = (link ? 1.2 : 1) / zoom; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke() }
      for (const d of dots) { g.globalAlpha = dim(d.id) ? 0.25 : 1; g.fillStyle = d.id === at || d === hover ? color.acc : color.mut; g.beginPath(); if (d.db) g.roundRect(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2, 2); else g.arc(d.x, d.y, d.r, 0, 7); g.fill() }
      g.font = `${12 / zoom}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round'
      for (const d of dots) { const show = d === hover || lit?.has(d.id) || (!hover && (zoom > 0.9 || d.r > 7 || dots.length < 40)); if (!show) continue; g.globalAlpha = 1; const t = d.name.length > 26 ? d.name.slice(0, 25) + '…' : d.name; g.strokeStyle = color.bg; g.lineWidth = 3 / zoom; g.strokeText(t, d.x, d.y + d.r + 3 / zoom); g.fillStyle = color.ink; g.fillText(t, d.x, d.y + d.r + 3 / zoom) }
      g.globalAlpha = 1
    }
    const loop = () => { if (heat > 0.02) { step(); if (!touched) fit() } else if (!fitted) fitted = true; draw(); frame = heat > 0.02 || held ? requestAnimationFrame(loop) : 0 }, wake = () => { if (!frame) frame = requestAnimationFrame(loop) }
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { while (heat > 0.02) step(); fit() }
    const spot = (e: PointerEvent | WheelEvent) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2 - ox) / zoom, (e.clientY - r.top - r.height / 2 - oy) / zoom] }, find = (e: PointerEvent) => { const [x, y] = spot(e); return dots.reduce<Dot | null>((m, d) => { const q = Math.hypot(d.x - x, d.y - y); return q < d.r + 7 / zoom && (!m || q < Math.hypot(m.x - x, m.y - y)) ? d : m }, null) }
    let down = false; const fingers = new Map<number, [number, number]>(), spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }
    const zoomTo = (e: PointerEvent | WheelEvent, z: number) => { touched = true; const [x, y] = spot(e); z = Math.max(0.15, Math.min(4, z)); ox += x * (zoom - z); oy += y * (zoom - z); zoom = z; wake() }
    const pd = (e: PointerEvent) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size > 1) { held = null; moved = 9; return } down = true; moved = 0; px = e.clientX; py = e.clientY; held = find(e); el.setPointerCapture(e.pointerId) }
    const pm = (e: PointerEvent) => { if (fingers.size === 2 && fingers.has(e.pointerId)) { const was = spread(); fingers.set(e.pointerId, [e.clientX, e.clientY]); px = e.clientX; py = e.clientY; return zoomTo(e, zoom * spread() / was) } if (!down) { const h = find(e); if (h !== hover) { hover = h; el.style.cursor = h ? 'pointer' : 'grab'; wake() } return } const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; moved += Math.abs(dx) + Math.abs(dy); if (moved < 4) return; touched = true; if (held) { [held.x, held.y] = spot(e); heat = Math.max(heat, 0.3) } else { ox += dx; oy += dy } wake() }
    const pu = (e: PointerEvent) => { fingers.delete(e.pointerId); if (fingers.size) { [[px, py]] = [...fingers.values()]; return } const d = held; down = false; held = null; if (d && moved < 4) { onClose(); go(space.id, d.id) } }
    const wh = (e: WheelEvent) => { e.preventDefault(); zoomTo(e, zoom * Math.exp(-e.deltaY * 0.0015)) }
    el.addEventListener('pointerdown', pd); el.addEventListener('pointermove', pm); el.addEventListener('pointerup', pu); el.addEventListener('pointercancel', pu); el.addEventListener('wheel', wh, { passive: false }); const ro = new ResizeObserver(wake); ro.observe(el); wake()
    return () => { cancelAnimationFrame(frame); ro.disconnect() }
  }, [])
  return <Dialog className="graph" label="Graph" onClose={onClose}><div className="dialog-head"><h2>Graph</h2><span className="muted small">{dots.length} {dots.length === 1 ? 'page' : 'pages'}{more > 0 && '. Items without links are left out'}. {matchMedia('(hover:none)').matches ? 'Tap one to open it, pinch to zoom.' : 'Click one to open it, scroll to zoom.'}</span><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div>
    <canvas ref={canvas} role="img" aria-label="Pages and the links between them" /><ul className="sr">{dots.map(d => <li key={d.id}><a href={`#/${space.id}/${d.id}`} onClick={onClose}>{d.name}</a></li>)}</ul></Dialog>
}
