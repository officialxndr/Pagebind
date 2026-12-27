import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Place } from './space'
import type { VP } from './Database'
import { titleOf } from './ui'

/** Rows on a map from OpenStreetMap. Tiles need a connection; the list below works without one. */
export default function MapView({ space, db, view, rows, add }: VP) {
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), pins = useRef<L.LayerGroup>(null), fitted = useRef(''), p = db.schema[view.place ?? '']
  const at = p ? rows.filter(r => Number.isFinite(r.props[p.id]?.lat) && Number.isFinite(r.props[p.id]?.lng)) : [], blank = rows.length - at.length, ready = !!p
  useEffect(() => {
    if (!ready || !el.current) return
    const m = L.map(el.current, { scrollWheelZoom: false }).setView([25, 5], 2); map.current = m; pins.current = L.layerGroup().addTo(m)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors' }).addTo(m)
    m.on('focus', () => m.scrollWheelZoom.enable()); m.on('blur', () => m.scrollWheelZoom.disable())
    const o = new ResizeObserver(() => m.invalidateSize()); o.observe(el.current)
    return () => { o.disconnect(); m.remove(); map.current = null; fitted.current = '' }
  }, [ready])
  useEffect(() => {
    const m = map.current, g = pins.current; if (!m || !g || !p) return
    g.clearLayers()
    for (const r of at) {
      const v = r.props[p.id] as Place, pop = document.createElement('div'), b = document.createElement('a'), s = document.createElement('span')
      b.textContent = titleOf(r); b.href = `#/${space.id}/${r.id}`; s.textContent = v.name; pop.append(b, s); pop.className = 'pin-pop'
      const icon = L.divIcon({ className: 'pin', iconSize: [30, 38], iconAnchor: [15, 36], popupAnchor: [0, -32], html: '<svg viewBox="0 0 30 38" width="30" height="38"><path d="M15 36C8 26 3 21 3 14a12 12 0 0 1 24 0c0 7-5 12-12 22z" fill="var(--acc)" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14" r="4.5" fill="#fff"/></svg>' })
      L.marker([v.lat!, v.lng!], { icon, title: titleOf(r), alt: titleOf(r) }).bindPopup(pop).addTo(g)
    }
    const key = at.map(r => `${r.props[p.id].lat},${r.props[p.id].lng}`).sort().join('|')
    if (at.length && key !== fitted.current) { fitted.current = key; m.fitBounds(L.latLngBounds(at.map(r => [r.props[p.id].lat, r.props[p.id].lng])), { padding: [50, 50], maxZoom: 14 }) }
  })
  if (!p) return <p className="muted pad">Choose a Place property, under View options.</p>
  return <div className="map-view"><div ref={el} className="map" />{blank > 0 && <p className="muted pad">{blank} {blank === 1 ? 'row has' : 'rows have'} no spot on the map yet. Fill in {p.name} and choose Find on the map.</p>}{!space.readOnly && <button className="add-row" onClick={() => add()}>+ New</button>}</div>
}
