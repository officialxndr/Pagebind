// Google Calendar, for people who sign in to it. Uses an app of the server owner's own making at Google.
import { createHash, randomBytes } from 'node:crypto'
import type { Happening, Wish } from './ics.ts'

const at = () => process.env.PAGEBIND_GOOGLE_URL // a stand-in for Google in tests
const AUTH = () => at() ? at() + '/auth' : 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN = () => at() ? at() + '/token' : 'https://oauth2.googleapis.com/token', API = () => at() ? at() + '/calendar/v3/' : 'https://www.googleapis.com/calendar/v3/'
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly']
export interface App { id: string; secret: string }
export class SignInAgain extends Error { constructor() { super('Google asks you to sign in again.') } }

const b64 = (b: Buffer) => b.toString('base64url')
export function begin(app: App, back: string) {
  const state = b64(randomBytes(24)), verifier = b64(randomBytes(48)), q = new URLSearchParams({ client_id: app.id, redirect_uri: back, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', state, code_challenge: b64(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256' })
  return { state, verifier, url: `${AUTH()}?${q}` }
}
async function token(body: Record<string, string>) {
  const r = await fetch(TOKEN(), { method: 'POST', body: new URLSearchParams(body), signal: AbortSignal.timeout(15_000) }).catch(() => { throw new Error('Google could not be reached.') }), j: any = await r.json().catch(() => ({}))
  if (!r.ok) { if (j.error === 'invalid_grant') throw new SignInAgain(); throw new Error(j.error === 'invalid_client' ? 'Google does not know this Client ID and secret. Check them under the calendar’s settings.' : j.error_description ? `Google said: ${String(j.error_description).slice(0, 200)}` : 'Google did not accept that.') }
  return j as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string; scope?: string }
}
export async function finish(app: App, code: string, verifier: string, back: string) {
  const t = await token({ grant_type: 'authorization_code', code, client_id: app.id, client_secret: app.secret, redirect_uri: back, code_verifier: verifier }); if (!t.refresh_token) throw new Error('Google did not allow lasting access. Try again.')
  if (t.scope && !t.scope.includes('calendar.events')) throw new Error('Pagebind needs the calendar boxes ticked on Google’s page. Try again and tick them.')
  let email = ''; try { email = JSON.parse(Buffer.from(t.id_token!.split('.')[1], 'base64url').toString()).email } catch { /* only a name for it */ } return { refresh: t.refresh_token, email: String(email || 'Google').slice(0, 200) }
}

export class Google {
  private held = new Map<string, { token: string; until: number }>()
  constructor(private app: () => App | null) {}
  private async access(refresh: string) {
    const h = this.held.get(refresh); if (h && h.until > Date.now()) return h.token
    const app = this.app(); if (!app) throw new Error('Google sign-in is not set up on this server.')
    const t = await token({ grant_type: 'refresh_token', refresh_token: refresh, client_id: app.id, client_secret: app.secret }); if (this.held.size > 200) this.held.clear(); this.held.set(refresh, { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 }); return t.access_token
  }
  private async call(refresh: string, method: string, path: string, body?: unknown): Promise<any> {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(API() + path, { method, headers: { authorization: 'Bearer ' + await this.access(refresh), ...(body !== undefined && { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Error('Google could not be reached.') })
      if (r.status === 401 && !i) { this.held.delete(refresh); continue }
      if (r.status === 204) return null; const j: any = await r.json().catch(() => ({})); if (r.ok) return j
      const why = String(j.error?.errors?.[0]?.reason ?? j.error?.status ?? '')
      throw new Error(/accessNotConfigured|SERVICE_DISABLED/.test(why) ? 'The Google Calendar API is not switched on for your Google app yet.' : r.status === 404 || r.status === 410 ? 'That event is not there any more.' : r.status === 403 && /rate|quota/i.test(why) ? 'Google is busy. Try again in a minute.' : r.status === 403 ? 'You can only look at that calendar.' : 'Google did not take that.')
    }
  }
  async calendars(refresh: string) {
    const out: { ref: string; name: string; color: string; write: boolean; off: boolean }[] = []; let page = ''
    do { const r = await this.call(refresh, 'GET', `users/me/calendarList?maxResults=250${page && '&pageToken=' + encodeURIComponent(page)}`); for (const c of r.items ?? []) out.push({ ref: c.id, name: String(c.summaryOverride ?? c.summary ?? c.id).slice(0, 100), color: String(c.backgroundColor ?? ''), write: c.accessRole === 'owner' || c.accessRole === 'writer', off: c.selected === false }); page = r.nextPageToken ?? '' } while (page && out.length < 500)
    return out
  }
  async events(refresh: string, cal: string, from: string, to: string): Promise<Happening[]> {
    const out: Happening[] = []; let page = ''
    do {
      const q = new URLSearchParams({ singleEvents: 'true', maxResults: '2500', timeMin: from + 'T00:00:00Z', timeMax: to + 'T00:00:00Z', ...(page && { pageToken: page }) }), r = await this.call(refresh, 'GET', `calendars/${encodeURIComponent(cal)}/events?${q}`)
      for (const e of r.items ?? []) { if (e.status === 'cancelled' || !e.start) continue; const t = (x: any) => x?.date ?? new Date(x?.dateTime).toISOString().slice(0, 16) + 'Z'; out.push({ id: e.id, title: e.summary || (e.visibility === 'private' ? 'Busy' : 'Untitled'), start: t(e.start), end: t(e.end ?? e.start), ...(e.location && { place: String(e.location).slice(0, 500) }), ...(e.description && { about: String(e.description).slice(0, 4000) }), ...(/^https:/.test(e.htmlLink ?? '') && { link: e.htmlLink }), ...(e.recurringEventId && { repeats: true }) }) }
      page = r.nextPageToken ?? ''
    } while (page && out.length < 10_000)
    return out
  }
  private when(v: string, zone: string) { return v.length === 10 ? { date: v, dateTime: null, timeZone: null } : { dateTime: v.slice(0, 16) + ':00', timeZone: zone, date: null } }
  private shape(w: Wish) { return { summary: w.title, location: w.place ?? '', description: w.about ?? '', start: this.when(w.start, w.zone), end: this.when(w.end, w.zone) } }
  async add(refresh: string, cal: string, w: Wish) { await this.call(refresh, 'POST', `calendars/${encodeURIComponent(cal)}/events`, { ...this.shape(w), ...(w.every && { recurrence: [`RRULE:FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[w.every]}`] }) }) }
  async edit(refresh: string, cal: string, id: string, series: boolean, w: Wish | null) {
    const path = (i: string) => `calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(i)}`
    if (!series) { await this.call(refresh, w ? 'PATCH' : 'DELETE', path(id), w ? this.shape(w) : undefined); return }
    const e = await this.call(refresh, 'GET', path(id)), top = e.recurringEventId ?? id; if (!w) { await this.call(refresh, 'DELETE', path(top)); return }
    const m = await this.call(refresh, 'GET', path(top)), words = { summary: w.title, location: w.place ?? '', description: w.about ?? '' }
    if (!m.start?.dateTime !== (w.start.length === 10)) throw new Error('A whole series cannot be switched between a time and all day here.')
    // Only the hours of a series are moved here. Its days are written in its rule.
    if (w.start.length === 10) { await this.call(refresh, 'PATCH', path(top), words); return }
    const zone = m.start.timeZone ?? w.zone, day = String(m.start.dateTime).slice(0, 10), long = Date.parse(w.end + 'Z') - Date.parse(w.start + 'Z'), start = `${day}T${w.start.slice(11, 16)}`, end = new Date(Date.parse(start + 'Z') + long).toISOString().slice(0, 16)
    await this.call(refresh, 'PATCH', path(top), { ...words, start: { dateTime: start + ':00', timeZone: w.zone === zone ? zone : w.zone }, end: { dateTime: end + ':00', timeZone: w.zone === zone ? zone : w.zone } })
  }
  async leave(refresh: string) { this.held.delete(refresh); if (!at()) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: refresh }), signal: AbortSignal.timeout(8000) }).catch(() => {}) }
}
