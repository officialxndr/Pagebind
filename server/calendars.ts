// The calendars each person has linked: signed in to Google, over CalDAV, by address, or from Home Assistant.
import fs from 'node:fs'
import path from 'node:path'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { Dav, type Login } from './caldav.ts'
import { begin, finish, Google, SignInAgain, type App } from './google.ts'
import { nameOf, read, type Happening, type Wish } from './ics.ts'
import { reach } from './reach.ts'

type Kind = 'google' | 'caldav' | 'link' | 'home'
interface Row { id: string; user: string; account: string | null; kind: Kind; ref: string; name: string; color: string; write: number }
export interface Shown { id: string; kind: Kind; name: string; color: string; write: boolean; account?: string }
export interface Event extends Happening { cal: string }
export class Oops extends Error { constructor(m: string, public status = 400) { super(m) } }
const COLORS = ['blue', 'green', 'amber', 'red', 'purple', 'teal', 'pink', 'orange', 'brown', 'gray'], id = () => randomBytes(10).toString('hex')
const HUES: [string, number[]][] = [['blue', [66, 133, 244]], ['green', [51, 170, 90]], ['amber', [240, 180, 40]], ['red', [215, 60, 50]], ['purple', [140, 80, 200]], ['teal', [30, 160, 165]], ['pink', [225, 90, 150]], ['orange', [240, 110, 40]], ['brown', [140, 100, 80]], ['gray', [120, 125, 135]]]
/** The app's own colour closest to the one a calendar has elsewhere. */
const near = (hex: string, n: number) => { const c = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex)?.slice(1).map(x => parseInt(x, 16)); return c ? HUES.map(([k, v]) => [k, v.reduce((a, x, i) => a + (x - c[i]) ** 2, 0)] as const).sort((a, b) => a[1] - b[1])[0][0] : COLORS[n % COLORS.length] }

export class Calendars {
  private key: Buffer; private google: Google; private waiting = new Map<string, { user: string; verifier: string; back: string; until: number }>(); private kept = new Map<string, { at: number; list: Promise<Happening[]> }>(); private files = new Map<string, { at: number; text: Promise<string> }>()
  constructor(private db: DatabaseSync, dir: string, private setting: (k: string) => string, private set: (k: string, v: string) => void, private anywhere: boolean) {
    db.exec(`CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL, secret TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS calendars(id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, account TEXT REFERENCES accounts ON DELETE CASCADE, kind TEXT NOT NULL, ref TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, write INTEGER NOT NULL, created INTEGER NOT NULL);`)
    // Passwords are locked with a key that is not in the database, so a copied backup gives nobody a way in.
    const f = path.join(dir, 'calendars.key'); if (!fs.existsSync(f)) fs.writeFileSync(f, randomBytes(32), { mode: 0o600 }); this.key = fs.readFileSync(f); this.google = new Google(() => this.app())
  }
  private lock(v: unknown) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', this.key, iv), d = Buffer.concat([c.update(JSON.stringify(v)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64') }
  private unlock<T>(s: string): T { try { const b = Buffer.from(s, 'base64'), c = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12)); c.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([c.update(b.subarray(28)), c.final()]).toString()) } catch { throw new SignInAgain() } }
  private rows(user: string) { return this.db.prepare('SELECT * FROM calendars WHERE user=? ORDER BY created, rowid').all(user) as unknown as Row[] }
  private account(user: string, a: string) { return this.db.prepare('SELECT id,name,kind,secret FROM accounts WHERE user=? AND id=?').get(user, a) as unknown as { id: string; name: string; kind: Kind; secret: string } | undefined }
  private one(user: string, c: string) { const r = this.rows(user).find(x => x.id === c); if (!r) throw new Oops('That calendar is not linked any more.', 404); return r }
  private put(user: string, account: string | null, kind: Kind, ref: string, name: string, color: string, write: boolean) { const all = this.rows(user); if (all.some(r => r.kind === kind && r.ref === ref && r.account === account)) return; if (all.length >= 60) throw new Oops('That is a lot of calendars. Take one off first.'); this.db.prepare('INSERT INTO calendars VALUES(?,?,?,?,?,?,?,?,?)').run(id(), user, account, kind, ref, name || 'Calendar', color, write ? 1 : 0, Date.now()) }

  // ---- Google
  private app(): App | null { const e = process.env; if (e.PAGEBIND_GOOGLE_ID && e.PAGEBIND_GOOGLE_SECRET) return { id: e.PAGEBIND_GOOGLE_ID, secret: e.PAGEBIND_GOOGLE_SECRET }; const s = this.setting('google'); try { return s ? this.unlock<App>(s) : null } catch { return null } }
  setApp(a: App | null) { this.set('google', a ? this.lock(a) : '') }
  start(user: string, back: string) {
    const app = this.app(); if (!app) throw new Oops('Google sign-in is not set up yet.'); if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}(\/[\w/.-]*)?$/.test(back)) throw new Oops('That is not an address Google may answer to.')
    const { state, verifier, url } = begin(app, back); for (const [k, w] of this.waiting) if (w.until < Date.now()) this.waiting.delete(k); if (this.waiting.size > 500) this.waiting.clear(); this.waiting.set(state, { user, verifier, back, until: Date.now() + 15 * 60_000 }); return { url }
  }
  async finish(state: string, code: string, user?: string) {
    const w = this.waiting.get(state); this.waiting.delete(state); if (!w || w.until < Date.now() || user && w.user !== user) throw new Oops('That sign-in took too long, or was started elsewhere. Try again.')
    const { refresh, email } = await finish(this.app()!, code, w.verifier, w.back), found = await this.google.calendars(refresh), was = this.db.prepare("SELECT id FROM accounts WHERE user=? AND kind='google' AND name=?").get(w.user, email) as { id: string } | undefined, a = was?.id ?? id()
    if (was) this.db.prepare('UPDATE accounts SET secret=? WHERE id=?').run(this.lock(refresh), a); else this.db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?)').run(a, w.user, 'google', email, this.lock(refresh), Date.now())
    found.filter(c => !c.off).forEach((c, i) => this.put(w.user, a, 'google', c.ref, c.name, near(c.color, i), c.write)); this.forget(w.user); return { email }
  }
  // ---- the rest
  async sign(user: string, l: Login, admin: boolean) {
    const found = await new Dav(l, this.anywhere || admin).calendars(), a = id(); this.db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?)').run(a, user, 'caldav', l.user, this.lock({ ...l, home: admin }), Date.now()); found.forEach((c, i) => this.put(user, a, 'caldav', c.ref, c.name, near(c.color, i), c.write)); return { count: found.length }
  }
  async follow(user: string, address: string, admin: boolean) {
    const url = address.trim().replace(/^webcals?:/i, 'https:'); if (!/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url) || url.length > 2000) throw new Oops('That is not the address of a calendar.')
    const text = await this.file(url, this.anywhere || admin, true), name = nameOf(text); this.put(user, null, 'link', this.lock({ url, home: admin }), name || new URL(url).hostname, COLORS[this.rows(user).length % COLORS.length], false)
  }
  private file(url: string, anywhere: boolean, now = false) {
    const h = this.files.get(url); if (h && !now && Date.now() - h.at < 15 * 60_000) return h.text
    const text = reach(url, { anywhere, headers: { accept: 'text/calendar, */*' } }).then(r => { if (r.status !== 200 || !/^\s*BEGIN:VCALENDAR/im.test(r.text.slice(0, 2000))) throw new Oops('There is no calendar at that address.'); return r.text })
    if (this.files.size > 300) this.files.clear(); this.files.set(url, { at: Date.now(), text }); text.catch(() => this.files.delete(url)); return text
  }
  /** Home Assistant's own calendars, when Pagebind runs as an app inside it. */
  private get ha() { const t = process.env.SUPERVISOR_TOKEN; return t ? { url: process.env.PAGEBIND_HA_URL ?? 'http://supervisor/core/api/', token: t } : null }
  private async home(path: string) { const h = this.ha; if (!h) throw new Oops('Pagebind is not running inside Home Assistant.'); const r = await fetch(h.url + path, { headers: { authorization: 'Bearer ' + h.token }, signal: AbortSignal.timeout(15_000) }).catch(() => null); if (!r?.ok) throw new Oops('Home Assistant did not answer.', 502); return r.json() as Promise<any> }
  async homes(user: string) { const mine = new Set(this.rows(user).filter(r => r.kind === 'home').map(r => r.ref)); return (await this.home('calendars') as any[]).map(c => ({ ref: String(c.entity_id), name: String(c.name ?? c.entity_id), on: mine.has(String(c.entity_id)) })) }
  async addHome(user: string, ref: string) { const c = (await this.homes(user)).find(x => x.ref === ref); if (!c) throw new Oops('Home Assistant has no such calendar.'); this.put(user, null, 'home', ref, c.name, COLORS[this.rows(user).length % COLORS.length], false) }

  list(user: string, admin: boolean) {
    const accounts = (this.db.prepare('SELECT id,name,kind FROM accounts WHERE user=? ORDER BY created').all(user) as any[]).map(a => ({ id: a.id, name: a.name, kind: a.kind }))
    return { google: !!this.app(), fixed: !!process.env.PAGEBIND_GOOGLE_ID, home: admin && !!this.ha, accounts, list: this.rows(user).map((r): Shown => ({ id: r.id, kind: r.kind, name: r.name, color: r.color, write: !!r.write, ...(r.account && { account: r.account }) })) }
  }
  alter(user: string, c: string, p: { name?: unknown; color?: unknown }) { const r = this.one(user, c), name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 100) : r.name, color = COLORS.includes(String(p.color)) ? String(p.color) : r.color; this.db.prepare('UPDATE calendars SET name=?,color=? WHERE id=?').run(name, color, r.id) }
  drop(user: string, c: string) { const r = this.one(user, c); this.db.prepare('DELETE FROM calendars WHERE id=?').run(r.id); if (r.account && !this.rows(user).some(x => x.account === r.account)) void this.leave(user, r.account) }
  async leave(user: string, a: string) { const x = this.account(user, a); if (!x) return; this.db.prepare('DELETE FROM accounts WHERE id=?').run(a); if (x.kind === 'google') try { await this.google.leave(this.unlock<string>(x.secret)) } catch { /* it is off this server either way */ } }
  /** Look again for calendars added to an account since. */
  async again(user: string, a: string) { const x = this.account(user, a); if (!x) throw new Oops('That account is not linked any more.', 404); const l = x.kind === 'google' ? (await this.google.calendars(this.unlock<string>(x.secret))).map(c => ({ ...c })) : await this.dav(x).calendars(); l.forEach((c, i) => this.put(user, a, x.kind, c.ref, c.name, near(c.color, i), c.write)) }
  private dav(x: { secret: string }) { const l = this.unlock<Login & { home?: boolean }>(x.secret); return new Dav(l, this.anywhere || !!l.home) }
  private forget(user: string) { for (const k of this.kept.keys()) if (k.startsWith(user)) this.kept.delete(k) }

  private async from(r: Row, from: string, to: string, now: boolean): Promise<Happening[]> {
    if (r.kind === 'home') return (await this.home(`calendars/${encodeURIComponent(r.ref)}?start=${from}T00:00:00Z&end=${to}T00:00:00Z`) as any[]).map((e, i) => { const t = (x: any) => x?.date ?? new Date(x?.dateTime ?? x).toISOString().slice(0, 16) + 'Z'; return { id: String(e.uid ?? i) + String(e.recurrence_id ?? ''), title: e.summary || 'Untitled', start: t(e.start), end: t(e.end), ...(e.location && { place: String(e.location).slice(0, 500) }), ...(e.description && { about: String(e.description).slice(0, 4000) }) } })
    if (r.kind === 'link') { const l = this.unlock<{ url: string; home?: boolean }>(r.ref); return read([{ href: '', data: await this.file(l.url, this.anywhere || !!l.home, now) }], from, to) }
    const x = this.account(r.user, r.account!)!; return r.kind === 'google' ? this.google.events(this.unlock<string>(x.secret), r.ref, from, to) : read(await this.dav(x).events(r.ref, from, to), from, to)
  }
  async events(user: string, from: string, to: string, now = false, only?: string[]) {
    if (!/^\d{4}-\d\d-\d\d$/.test(from) || !/^\d{4}-\d\d-\d\d$/.test(to) || !(Date.parse(to) > Date.parse(from)) || Date.parse(to) - Date.parse(from) > 500 * 864e5) throw new Oops('Choose which days to show.')
    if (now) this.forget(user); if (this.kept.size > 1000) this.kept.clear(); const out: Event[] = [], wrong: Record<string, string> = {}
    await Promise.all(this.rows(user).filter(r => !only || only.includes(r.id)).map(async r => { const k = `${user} ${r.id} ${from} ${to}`; let h = this.kept.get(k); if (!h || Date.now() - h.at > 90_000) { const list = this.from(r, from, to, now); this.kept.set(k, h = { at: Date.now(), list }); list.catch(() => this.kept.delete(k)) } try { for (const e of await h.list) out.push({ ...e, cal: r.id }) } catch (e: any) { wrong[r.id] = e instanceof Error ? e.message : 'That calendar could not be read.' } }))
    return { events: out, wrong }
  }
  async write(user: string, c: string, w: Wish | null, e = '', series = false) {
    const r = this.one(user, c); if (!r.write || !r.account) throw new Oops('You can only look at that calendar.', 403); const x = this.account(user, r.account)!; if (!e && !w) return
    if (r.kind === 'google') { const s = this.unlock<string>(x.secret); if (e) await this.google.edit(s, r.ref, e, series, w); else await this.google.add(s, r.ref, w!) } else { const d = this.dav(x); if (e) await d.edit(r.ref, e, series, w); else await d.add(r.ref, w!) }
    this.forget(user)
  }
}
/** Checks what someone asked an event to be. */
export function wish(b: any): Wish {
  const t = (v: unknown, n: number) => typeof v === 'string' ? v.trim().slice(0, n) : '', when = /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/, w = { title: t(b?.title, 500) || 'Untitled', start: String(b?.start ?? ''), end: String(b?.end ?? ''), zone: String(b?.zone ?? 'UTC'), place: t(b?.place, 500), about: t(b?.about, 8000), every: ['day', 'week', 'month', 'year'].includes(b?.every) ? b.every : undefined }
  let zone = true; try { new Intl.DateTimeFormat('en', { timeZone: w.zone }) } catch { zone = false }
  if (!zone || !when.test(w.start) || !when.test(w.end) || w.start.length !== w.end.length || isNaN(Date.parse(w.start)) || isNaN(Date.parse(w.end)) || !(w.end > w.start)) throw new Oops('The end has to come after the start.'); return w
}
