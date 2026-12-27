// What this person should hear about: replies, mentions, things given to them, and reminders. All of it is worked out from the space, so nothing has to be delivered.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AtSign, Bell, BellRing, MessageSquare, UserRoundCheck, X } from 'lucide-react'
import { DefaultThreadStoreAuth } from '@blocknote/core/comments'
import { YjsThreadStore } from '@blocknote/core/yjs'
import { inTrash, useSnap, type Page, type Prop, type Space } from './space'
import { config, inDesktop, prefs, setConfig, useConfig } from './config'
import { isDay, isDone, propsOf, showDate, showTime } from './values'
import { Dialog, go, Icon, titleOf, toast } from './ui'

export interface News { key: string; at: number; page: string; kind: 'note' | 'call' | 'given' | 'due'; who?: string; text: string }
export const REMIND: Record<string, [string, number]> = { day: ['On the day, at 9:00', 0], before: ['The day before, at 9:00', 1], week: ['A week before, at 9:00', 7], at: ['At the time', 0], quarter: ['15 minutes before', 15], hour: ['An hour before', 60] }
/** When a date should be brought up. Without a time of day, reminders that need one fall back to that morning. */
export function remindAt(v: string, how: string) {
  v = v.split('/')[0]; const timed = v[10] === 'T', d = new Date(timed ? v : v + 'T09:00'), n = REMIND[how]?.[1] ?? 0
  if (['at', 'quarter', 'hour'].includes(how)) return timed ? +d - n * 60_000 : +d
  d.setHours(9, 0, 0, 0); d.setDate(d.getDate() - n); return +d
}
const words = (b: any): string => typeof b === 'string' ? b : Array.isArray(b) ? b.map(words).join(' ') : b?.text ?? words(b?.content ?? '') + words(b?.children ?? '')
const LONG = 21 * 864e5

export function newsOf(space: Space, now = Date.now()): News[] {
  const me = config.me, s = space.snap, out: News[] = []; if (!me) return out
  const props = new Map<string, { people: Prop[]; due: Prop[] }>(), of = (db: Page) => { let p = props.get(db.id); if (!p) { const l = propsOf(db); props.set(db.id, p = { people: l.filter(x => x.type === 'person'), due: l.filter(x => x.type === 'date' && x.remind) }) } return p }
  const given = (p: Page) => { const db = s.pages[p.parent ?? '']; return p.kind === 'row' && !!db && of(db).people.some(x => p.props[x.id] === me.id) }, mine = (p: Page) => p.by === me.id || given(p), live = (p?: Page): p is Page => !!p && p.kind !== 'template' && !inTrash(s, p.id)
  const named = (t: string) => t.toLowerCase().includes('@' + me.name.toLowerCase()), talked = new Set(s.notes.filter(n => n.by === me.id).map(n => n.page))
  for (const n of s.notes) { const p = s.pages[n.page]; if (n.by === me.id || now - n.at > LONG || !live(p)) continue; const call = named(n.text); if (call || mine(p) || talked.has(p.id)) out.push({ key: n.id, at: n.at, page: p.id, kind: call ? 'call' : 'note', who: n.by, text: n.text }) }
  for (const name of space.doc.share.keys()) if (name.startsWith('threads:')) {
    const p = s.pages[name.slice(8)]; if (!live(p)) continue
    for (const t of new YjsThreadStore(me.id, space.threads(p.id), new DefaultThreadStoreAuth(me.id, 'comment')).getThreads().values()) { if (t.resolved || t.deletedAt) continue; const part = mine(p) || t.comments.some(c => c.userId === me.id); for (const c of t.comments) if (c.userId !== me.id && !c.deletedAt && now - +c.createdAt < LONG) { const text = words(c.body).trim(), call = named(text); if (part || call) out.push({ key: c.id, at: +c.createdAt, page: p.id, kind: call ? 'call' : 'note', who: c.userId, text }) } }
  }
  for (const p of Object.values(s.pages)) {
    if (p.draft) { const o = s.pages[p.draft.of], at = p.draft.sent; if (at && p.by && p.by !== me.id && now - at < LONG && live(p) && live(o) && (o.by === me.id || given(o) || o.editor === me.id)) out.push({ key: 's' + p.id, at, page: o.id, kind: 'note', who: p.by, text: 'suggested changes to this page' }); continue }
    if (p.asked && p.asked.to === me.id && p.asked.by !== me.id && now - p.asked.at < LONG && live(p) && given(p)) out.push({ key: 'g' + p.id + p.asked.at, at: p.asked.at, page: p.id, kind: 'given', who: p.asked.by, text: '' })
    const c = p.called?.[me.name]; if (c && c.by !== me.id && now - c.at < LONG && live(p)) out.push({ key: 'c' + p.id + c.at, at: c.at, page: p.id, kind: 'call', who: c.by, text: '' })
    for (const [v, who] of p.alarms ?? []) { if (who !== me.id || !isDay(v) || !live(p)) continue; const at = remindAt(v, 'at'); if (at <= now && now - at < LONG) out.push({ key: `a${p.id}${v}`, at, page: p.id, kind: 'due', text: `Reminder: ${showDate(v)}` }) }
    const db = p.kind === 'row' ? s.pages[p.parent ?? ''] : undefined; if (!db || !of(db).due.length || !live(p)) continue
    for (const d of of(db).due) { const v = p.props[d.id]; if (!isDay(v)) continue; const due = remindAt(v, d.remind!), l = of(db).people, held = l.some(x => p.props[x.id]), at = due > now ? due : Math.max(due, p.dated && p.dated.by !== me.id ? p.dated.at : 0, p.asked?.to === me.id && p.asked.by !== me.id ? p.asked.at : 0) /* already due when it came to them: it is news now */; if (at > now || now - at > LONG || (held ? !given(p) : p.by && p.by !== me.id && s.people[p.by]) || isDone(db, p)) continue; out.push({ key: `d${p.id}${d.id}${v}`, at, page: p.id, kind: 'due', text: `${d.name}: ${showDate(v)}` }) }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 100)
}
const lastSeen = (space: Space) => Math.max(Number(space.meta.get('seen:' + config.me?.id) ?? 0), config.seen ?? 0)
const line = (space: Space, n: News) => { const who = n.who ? space.snap.people[n.who]?.name ?? 'Someone' : ''; return n.kind === 'due' ? n.text : n.kind === 'given' ? `${who} gave this to you` : n.kind === 'call' && !n.text ? `${who} mentioned you on this page` : `${who}: ${n.text}` }

/** Keeps the list current, and speaks up once when something new comes in. */
export function useNews(space: Space) {
  const snap = useSnap(space), c = useConfig(), [tick, setTick] = useState(0), list = useMemo(() => newsOf(space), [snap, tick, c.me]), seen = lastSeen(space), told = useRef(Date.now())
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 20_000); return () => clearInterval(t) }, [])
  useEffect(() => {
    const quiet = prefs().quiet ?? [], fresh = list.filter(n => n.at > told.current && !quiet.includes(n.kind)); if (!fresh.length) return
    told.current = Math.max(...fresh.map(n => n.at)); const n = fresh.find(n => document.hidden || !location.hash.split('/').includes(n.page)); if (!n) return
    const t = titleOf(space.snap.pages[n.page]), msg = line(space, n)
    toast(`${t}. ${msg.length > 90 ? msg.slice(0, 90) + '…' : msg}`, { label: 'Open', run: () => go(space.id, n.page) })
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { try { const o = new Notification(t, { body: msg, icon: './icon-192.png', tag: n.key }); o.onclick = () => { window.focus(); go(space.id, n.page) } } catch { /* phones only allow these from the service worker */ } }
  }, [list, space])
  return { list, unread: list.filter(n => n.at > seen && !c.prefs?.quiet?.includes(n.kind)).length, seen }
}
const ICONS = { note: MessageSquare, call: AtSign, given: UserRoundCheck, due: Bell }
export function Inbox({ space, news, onClose }: { space: Space; news: { list: News[]; seen: number }; onClose: () => void }) {
  const [since] = useState(news.seen), [ask, setAsk] = useState(() => !inDesktop && 'Notification' in window && Notification.permission === 'default')
  useEffect(() => { const now = Date.now(); if (space.readOnly) setConfig({ seen: now }); else space.doc.transact(() => space.meta.set('seen:' + config.me?.id, now), 'star') }, [space])
  return <Dialog className="finder inbox" label="Inbox" onClose={onClose}><div className="dialog-head"><h2>Inbox</h2><button className="ghost-btn" aria-label="Close" onClick={onClose}><X size={19} /></button></div>
    <div className="hits">{news.list.map(n => { const I = ICONS[n.kind], p = space.snap.pages[n.page]; return <button key={n.key} onClick={() => { onClose(); go(space.id, n.page) }}><I size={18} /><span><b><Icon page={p} size={15} />{titleOf(p)}</b><small>{line(space, n)}</small></span><time className="end muted">{showTime(n.at)}</time>{n.at > since && <i className="new" title="New" />}</button> })}
      {!news.list.length && <p className="muted pad">Nothing to catch up on. Comments, mentions, items given to you and reminders show up here.</p>}</div>
    {ask && <button className="item notify" onClick={() => void Notification.requestPermission().then(() => setAsk(false))}><BellRing size={16} />Also show these as notifications on this device</button>}</Dialog>
}
