// This person's own calendars from elsewhere, by way of the server.
import { useCallback, useEffect, useRef, useState } from 'react'
import { call, config, inDesktop, useConfig } from './config'
import { iso } from './values'

export interface Linked { id: string; kind: 'google' | 'caldav' | 'link' | 'home'; name: string; color: string; write: boolean; account?: string }
export interface Info { google: boolean; fixed: boolean; home: boolean; accounts: { id: string; name: string; kind: string }[]; list: Linked[] }
export interface Outside { id: string; cal: string; title: string; start: string; end: string; place?: string; about?: string; link?: string; repeats?: boolean }
export interface Wish { title: string; start: string; end: string; place?: string; about?: string; every?: string }
export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const two = (n: number) => String(n).padStart(2, '0')
/** Moments from elsewhere, as this device's clock shows them. */
export const here = (v: string) => { if (!v.endsWith('Z')) return v; const d = new Date(v.replace(/Z$/, ':00Z')); return `${iso(d)}T${two(d.getHours())}:${two(d.getMinutes())}` }

export function useLinked(from: string, to: string) {
  const c = useConfig(), [info, setInfo] = useState<Info | null>(null), [events, setEvents] = useState<Outside[]>([]), [wrong, setWrong] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [down, setDown] = useState(''), want = useRef(''), on = !!c.server
  const load = useCallback(async (now = false) => {
    if (!config.server) { setInfo(null); setEvents([]); return }
    const k = want.current = `${from} ${to}`; setBusy(true)
    try { const i = await call<Info>('GET', 'calendars'); setInfo(i); setDown(''); if (!i.list.length) { setEvents([]); setWrong({}); return } const r = await call<{ events: Outside[]; wrong: Record<string, string> }>('POST', 'calendars/events', { from, to, now }); if (want.current === k) { setEvents(r.events.map(e => ({ ...e, start: here(e.start), end: here(e.end) }))); setWrong(r.wrong) } }
    catch (e: any) { setDown(e.status === 404 ? 'Your server is too old for linked calendars. Update it to use them.' : e.message) } finally { if (want.current === k) setBusy(false) }
  }, [from, to, on])
  useEffect(() => { void load(); const t = setInterval(() => void load(), 5 * 60_000), f = () => { if (!document.hidden) void load() }; document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [load])
  return { info, events, setEvents, wrong, busy, down, load }
}
export const write = (cal: string, w: Wish | null, id = '', series = false) => call('POST', `calendars/${cal}/write`, { ...w, zone: ZONE, id, series, ...(!w && { gone: true }) })

const native = (cmd: string) => (window as any).__TAURI_INTERNALS__.invoke(cmd)
/** Where Google sends people back to. The app on a computer listens for it. A server on this very computer answers itself. Elsewhere the address is copied over by hand. */
export async function googleSignIn(): Promise<{ how: 'done'; email: string } | { how: 'wait' } | { how: 'paste' }> {
  const go = async (back: string) => { const { url } = await call<{ url: string }>('POST', 'calendars/google/start', { back }); window.open(url, '_blank', 'noreferrer') }
  if (inDesktop) { const port = await native('google_listen'); await go(`http://127.0.0.1:${port}/`); return { how: 'done', email: await googleDone(await native('google_wait')) } }
  const at = new URL(config.server!.url); if (at.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(at.hostname) && at.port && at.host === location.host) { await go(at.origin + '/api/google/back'); return { how: 'wait' } }
  await go('http://127.0.0.1:47821/'); return { how: 'paste' }
}
export async function googleDone(address: string) {
  const q = new URL(address.trim(), 'http://127.0.0.1/').searchParams; if (q.get('error')) throw new Error('You did not allow it, so nothing was linked.'); if (!q.get('code') || !q.get('state')) throw new Error('That is not the whole address. Copy all of it from the address bar.')
  return (await call<{ email: string }>('POST', 'calendars/google/finish', { state: q.get('state'), code: q.get('code') })).email
}
