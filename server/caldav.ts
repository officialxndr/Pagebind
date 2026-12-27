// Calendars on iCloud, Nextcloud, Fastmail and others, over the standard they share (CalDAV).
import { randomBytes } from 'node:crypto'
import { reach, type Answer, type Ask } from './reach.ts'
import { change, fresh, type Piece, type Wish } from './ics.ts'

export interface Login { url: string; user: string; pass: string }
export interface Found { ref: string; name: string; color: string; write: boolean }
interface El { name: string; kids: El[]; text: string }
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }, plain = (t: string) => t.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (_, d, x, n) => n ? ENT[n.toLowerCase()] : String.fromCodePoint(Math.min(0x10ffff, d ? Number(d) : parseInt(x, 16))))
/** Just enough XML: names without their prefix, what is inside, and text. */
export function xml(s: string): El {
  const root: El = { name: '', kids: [], text: '' }, at = [root]
  for (let i = 0; i < s.length;) {
    const j = s.indexOf('<', i), top = at[at.length - 1]; if (j < 0) break; if (j > i) top.text += plain(s.slice(i, j))
    if (s.startsWith('<![CDATA[', j)) { const e = s.indexOf(']]>', j); if (e < 0) break; top.text += s.slice(j + 9, e); i = e + 3; continue }
    if (s.startsWith('<!--', j)) { const e = s.indexOf('-->', j); if (e < 0) break; i = e + 3; continue }
    const e = s.indexOf('>', j); if (e < 0) break; const tag = s.slice(j + 1, e); i = e + 1
    if (tag[0] === '?' || tag[0] === '!') continue; if (tag[0] === '/') { if (at.length > 1) at.pop(); continue }
    const el: El = { name: /^[^\s/]+/.exec(tag)?.[0].replace(/^.*:/, '').toLowerCase() ?? '', kids: [], text: '' }; top.kids.push(el); if (!tag.endsWith('/')) { at.push(el); if (at.length > 60) throw new Error('That server gave an odd answer.') }
  }
  return root
}
const all = (e: El, name: string): El[] => e.kids.flatMap(k => [...(k.name === name ? [k] : []), ...all(k, name)]), one = (e: El | undefined, ...path: string[]): El | undefined => path.reduce<El | undefined>((x, n) => x && all(x, n)[0], e)
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`)
const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"'

export class Dav {
  constructor(private l: Login, private anywhere: boolean) {}
  private async ask(url: string | URL, o: Ask): Promise<Answer> {
    const r = await reach(url, { ...o, login: `${this.l.user}:${this.l.pass}`, anywhere: this.anywhere })
    if (r.status === 401 || r.status === 403 && o.method === 'PROPFIND') throw new Error('That name or app password was not accepted.'); return r
  }
  private async props(url: string | URL, depth: 0 | 1, want: string) {
    const r = await this.ask(url, { method: 'PROPFIND', headers: { depth: String(depth), 'content-type': 'application/xml; charset=utf-8' }, body: `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${want}</d:prop></d:propfind>` })
    return r.status === 207 ? { at: r.url, list: all(xml(r.text), 'response') } : null
  }
  /** Finds this person's calendars, wherever on the server they are. */
  async calendars(): Promise<Found[]> {
    const start = new URL(this.l.url), tries = [start, new URL('/.well-known/caldav', start), new URL('/', start)]; let home: URL | null = null, who: URL | null = null
    for (const t of tries) { let r; try { r = await this.props(t, 0, '<d:current-user-principal/><c:calendar-home-set/>') } catch (e: any) { if (/not accepted/.test(e.message)) throw e; continue } if (!r) continue
      const h = one(r.list[0], 'calendar-home-set', 'href')?.text.trim(), p = one(r.list[0], 'current-user-principal', 'href')?.text.trim(); if (h) { home = new URL(h, r.at); break } if (p) { who = new URL(p, r.at); break } }
    if (!home && who) { const r = await this.props(who, 0, '<c:calendar-home-set/>'), h = one(r?.list[0], 'calendar-home-set', 'href')?.text.trim(); if (r && h) home = new URL(h, r.at) }
    const r = await this.props(home ?? start, 1, '<d:displayname/><d:resourcetype/><a:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/>')
    const out = (r?.list ?? []).filter(x => one(x, 'resourcetype', 'calendar') ).map(x => { const p = one(x, 'current-user-privilege-set'), href = new URL(one(x, 'href')!.text.trim(), r!.at); return { ref: href.href, name: (one(x, 'displayname')?.text.trim() || decodeURIComponent(href.pathname.split('/').filter(Boolean).at(-1) ?? 'Calendar')).slice(0, 100), color: /#[\da-f]{6}/i.exec(one(x, 'calendar-color')?.text ?? '')?.[0] ?? '', write: !p || !!(one(p, 'write') || one(p, 'write-content') || one(p, 'all') || one(p, 'bind')) } })
    if (!out.length) throw new Error('No calendars were found at that address.'); return out
  }
  async events(ref: string, from: string, to: string): Promise<Piece[]> {
    const t = (d: string) => d.replace(/-/g, '') + 'T000000Z'
    const r = await this.ask(ref, { method: 'REPORT', headers: { depth: '1', 'content-type': 'application/xml; charset=utf-8' }, body: `<?xml version="1.0" encoding="utf-8"?><c:calendar-query ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${esc(t(from))}" end="${esc(t(to))}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>` })
    if (r.status !== 207) throw new Error('That calendar could not be read.')
    return all(xml(r.text), 'response').flatMap(x => { const h = one(x, 'href')?.text.trim(), data = one(x, 'calendar-data')?.text; return h && data ? [{ href: new URL(h, r.url).href, data }] : [] })
  }
  /** Only addresses inside the calendar itself are ever written to. */
  private inside(ref: string, href: string) { const a = new URL(ref), b = new URL(href, a); if (a.origin !== b.origin && !b.hostname.endsWith(a.hostname.split('.').slice(-2).join('.')) || !b.pathname.startsWith(a.pathname.replace(/\/?$/, '/')) || /\.\.|%2e|%2f/i.test(b.pathname)) throw new Error('That event is not in this calendar.'); return b }
  async add(ref: string, w: Wish) {
    const uid = randomBytes(16).toString('hex'), to = new URL(`${uid}.ics`, ref.replace(/\/?$/, '/')), r = await this.ask(to, { method: 'PUT', headers: { 'content-type': 'text/calendar; charset=utf-8', 'if-none-match': '*' }, body: fresh(uid, w) })
    if (r.status < 200 || r.status > 299) throw new Error('The calendar did not take that event.')
  }
  async edit(ref: string, id: string, series: boolean, w: Wish | null) {
    let x: unknown; try { x = JSON.parse(id) } catch { /* below */ } if (!Array.isArray(x) || x.length !== 3 || !x.every(v => typeof v === 'string')) throw new Error('That event is not there any more.')
    const [href, uid, rid] = x as string[], at = this.inside(ref, href)
    for (let i = 0; i < 2; i++) {
      const was = await this.ask(at, {}), tag = String(was.headers.etag ?? ''); if (was.status !== 200) throw new Error('That event is not there any more.')
      const next = change(was.text, uid, rid, series, w), r = await this.ask(at, next === null ? { method: 'DELETE', headers: tag ? { 'if-match': tag } : {} } : { method: 'PUT', headers: { 'content-type': 'text/calendar; charset=utf-8', ...(tag && { 'if-match': tag }) }, body: next })
      if (r.status === 412) continue; if (r.status < 200 || r.status > 299) throw new Error('The calendar did not take that change.'); return
    }
    throw new Error('Someone else changed that event at the same moment. Try again.')
  }
}
