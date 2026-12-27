// Spaces in the settings: how each one looks, what is in it, and leaving, deleting or bringing one back.
import { useEffect, useState } from 'react'
import { Check, LogOut, Plus, RotateCcw, Smile, Trash2 } from 'lucide-react'
import { ACCENTS, contrastOn, setLook } from './appearance'
import { call, setPrefs, useConfig, type Role } from './config'
import { EmojiPicker } from './emoji'
import { addSpace, bringBack, colorFor, dropSpace, goneSpaces, inTrash, leaveSpace, spaces, useSnap, useSpaces, type Space } from './space'
import { Glyph, go, Menu, TextField, toast } from './ui'

/** The small square a space is known by: its emoji or first letter, on its colour. */
export function SpaceMark({ space, size = 22 }: { space?: Space; size?: number }) {
  const s = space?.snap, bg = s?.color || colorFor(space?.id ?? '')
  return <span className="space-mark" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.58, background: s?.icon ? `color-mix(in srgb,${bg} 26%,var(--panel))` : bg, color: contrastOn(bg) }}>{s?.icon ? <Glyph icon={s.icon} /> : [...(s?.name.trim() || '?')][0].toUpperCase()}</span>
}
/** A row of colours, with none and any other at the ends. */
export function SpaceColors({ space }: { space: Space }) {
  const { color } = useSnap(space), set = (c: string) => space.dress({ color: c })
  return <div className="accents space-colors" role="group" aria-label="Colour of this space"><button className="none" aria-label="No colour" title="No colour" aria-pressed={!color} onClick={() => set('')} />{ACCENTS.map(([n, c]) => <button key={c} aria-label={n} title={n} aria-pressed={color === c} style={{ background: c }} onClick={() => set(c)}>{color === c && <Check size={16} />}</button>)}<label className="custom" aria-label="Choose any colour" title="Choose any colour" style={{ background: color && !ACCENTS.some(a => a[1] === color) ? color : undefined }}><input type="color" value={color || '#2452d6'} onChange={e => set(e.target.value)} /></label></div>
}
const n = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`
const facts = (space: Space) => { const l = Object.values(space.snap.pages).filter(p => p.kind !== 'synced' && p.kind !== 'template' && !inTrash(space.snap, p.id)), of = (k: string) => l.filter(p => p.kind === k).length; return [n(of('page'), 'page'), n(of('db'), 'database'), n(of('row'), 'item')].join(', ') }
const ROLES: Record<Role, string> = { owner: 'Owner', editor: 'Can edit', viewer: 'View only' }

export function SpacesTab({ space }: { space: Space }) {
  useSpaces()
  const c = useConfig(), snap = useSnap(space), off = space.readOnly, [sure, setSure] = useState(''), [busy, setBusy] = useState(false), [gone, setGone] = useState<Awaited<ReturnType<typeof goneSpaces>>>([])
  const look = () => goneSpaces().then(setGone, () => {}); useEffect(() => void look(), [c.spaces.length, c.gone])
  const run = async (f: () => Promise<unknown>) => { setBusy(true); try { await f() } catch (e: any) { toast(e.message) } finally { setBusy(false); setSure('') } }
  /** Step out of a space before it goes, so nothing on screen is left without one. */
  const away = async (id: string, f: () => Promise<unknown>, done: (name: string) => void) => {
    const name = spaces.get(id)?.snap.name ?? 'The space', next = c.spaces.find(s => s.id !== id)
    if (!next) return toast('This is your only space. Make another one first.')
    if (id === space.id) { const m = c.server && await call('GET', 'me').then(() => '', e => e.message); if (m) return toast(m); go(next.id); await new Promise(r => setTimeout(r, 120)) }
    await f(); done(name)
  }
  const back = (id: string, name: string) => bringBack(id).then(() => { toast(`“${name}” is back.`, { label: 'Open', run: () => go(id) }); void look() }, e => toast(e.message))
  const remove = (id: string) => run(() => away(id, () => dropSpace(id), name => toast(`“${name}” was deleted.`, { label: 'Undo', run: () => void back(id, name) })))
  const leave = (id: string) => run(() => away(id, () => leaveSpace(id), name => toast(`You left “${name}”.`)))
  return <><h1>Spaces</h1><p className="muted">A space holds its own pages and is shared as a whole. Keep work and home apart, or make one for each group of people.</p>
    <div className="space-card"><SpaceMark space={space} size={58} /><div><b>{snap.name}</b><span className="muted">{facts(space)}</span></div></div>
    {off ? <p className="muted">You can look at this space, but not change it.</p> : <>
      <label className="field">Name<TextField aria-label="Name of this space" maxLength={80} value={snap.name} onSave={v => v.trim() && space.rename(v.trim())} /></label>
      <div className="row-btns"><Menu className="btn plain" width={328} label={<><Smile size={16} />{snap.icon ? 'Change icon' : 'Add an icon'}</>}>{close => <EmojiPicker pick={e => { space.dress({ icon: e }); close() }} />}</Menu>{snap.icon && <button className="btn plain" onClick={() => space.dress({ icon: '' })}><Trash2 size={16} />Remove icon</button>}</div>
      <h3>Colour</h3><p className="muted">Everyone in this space sees its colour. Buttons and links wear it too while the space is open.</p><SpaceColors space={space} /></>}
    <label className="switch-line"><input type="checkbox" className="check" checked={!c.prefs?.plain} onChange={e => { setPrefs({ plain: e.target.checked ? undefined : true }); setLook({}) }} /><span>Let spaces bring their own colour<small>Turn this off to keep your own accent colour everywhere on this device.</small></span></label>
    <h3>Your spaces</h3><div className="rows space-rows">{c.spaces.map(s => { const x = spaces.get(s.id), name = x?.snap.name || 'Loading…', here = s.id === space.id, owner = s.role === 'owner'
      return <div key={s.id}><SpaceMark space={x} size={28} /><b>{name}<small>{here ? 'Open now' : ROLES[s.role]}{here && !owner && `, ${ROLES[s.role].toLowerCase()}`}</small></b>
        {sure === s.id ? <div className="sure"><p>{owner ? <>Delete “{name}” and everything in it{x && ` (${facts(x)})`}?{c.server && ' Everyone who shares it loses it too.'} You can bring it back for 30 days.</> : <>Leave “{name}”? You need to be invited to get back in.</>}</p><div className="row-btns"><button className="btn red" disabled={busy} onClick={() => void (owner ? remove : leave)(s.id)}>{busy ? 'One moment…' : owner ? 'Delete space' : 'Leave space'}</button><button className="btn plain" disabled={busy} onClick={() => setSure('')}>Keep it</button></div></div>
          : <>{!here && <button className="link" onClick={() => go(s.id)}>Open</button>}{(c.spaces.length > 1 || !owner) && <button className="ghost-btn" aria-label={`${owner ? 'Delete' : 'Leave'} ${name}`} title={owner ? 'Delete' : 'Leave'} onClick={() => setSure(s.id)}>{owner ? <Trash2 size={17} /> : <LogOut size={17} />}</button>}</>}</div> })}</div>
    {c.spaces.length < 2 && <p className="muted small">You always have at least one space. Make another before deleting this one.</p>}
    <div className="row-btns"><button className="btn plain" onClick={() => void run(async () => go(await addSpace('New space')))}><Plus size={16} />New space</button></div>
    {!!gone.length && <><h3>Recently deleted</h3><p className="muted">Kept for 30 days, then removed for good.</p><div className="rows">{gone.map(g => <div key={g.id}><Trash2 size={18} /><b>{g.name}<small>{(d => d > 0 ? `${n(d, 'day')} left` : 'Removed soon')(Math.ceil(30 - (Date.now() - g.at) / 864e5))}{g.here && c.server ? ', only on this device' : ''}</small></b><button className="link" onClick={() => void back(g.id, g.name)}><RotateCcw size={16} />Bring back</button></div>)}</div></>}</>
}
