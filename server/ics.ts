// Reading and changing calendar files, the format nearly every calendar shares.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import ICAL from 'ical.js'

/** One thing in a calendar. Days are 2027-01-02. Times end in Z, or have no zone when they are the same wherever you are. The end is the first moment after it. */
export interface Happening { id: string; title: string; start: string; end: string; place?: string; about?: string; link?: string; /** One of a series. */ repeats?: boolean }
export interface Piece { href: string; data: string }
/** What someone wants an event to be. Times are as their own clock shows them. */
export interface Wish { title: string; start: string; end: string; zone: string; place?: string; about?: string; every?: 'day' | 'week' | 'month' | 'year' }

const two = (n: number) => String(n).padStart(2, '0'), WORK = 'homeleaf-calendar'
/** How far a zone is from UTC at a moment, in minutes. */
export function offset(zone: string, at: number) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map(x => [x.type, Number(x.value)])); return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at) / 60_000) }
/** The moment a clock in some zone shows this time. */
export function moment(local: string, zone: string) { const t = Date.parse(local.slice(0, 16) + 'Z'); let u = t; for (let i = 0; i < 2; i++) u = t - offset(zone, u) * 60_000; return new Date(u) }
const known = (zone: string) => { try { offset(zone, 0); return true } catch { return false } }

const say = (t: ICAL.Time, zone?: string) => {
  const day = `${t.year}-${two(t.month)}-${two(t.day)}`; if (t.isDate) return day
  const local = `${day}T${two(t.hour)}:${two(t.minute)}`, z = t.zone
  if (z && z !== ICAL.Timezone.localTimezone) return new Date(t.toUnixTime() * 1000).toISOString().slice(0, 16) + 'Z'
  return zone && known(zone) ? moment(local, zone).toISOString().slice(0, 16) + 'Z' : local
}
/** Every event between two days, with series written out. */
export function spread(l: Piece[], from: string, to: string): Happening[] {
  const a = ICAL.Time.fromDateString(from), b = ICAL.Time.fromDateString(to), out: Happening[] = []
  for (const { href, data } of l) {
    let root: ICAL.Component; try { root = new ICAL.Component(ICAL.parse(data)) } catch { continue }
    for (const cal of root.name === 'vcalendar' ? [root] : root.getAllSubcomponents('vcalendar')) {
      const zones = new Map<string, ICAL.Timezone>(); for (const z of cal.getAllSubcomponents('vtimezone')) { const t = new ICAL.Timezone(z); zones.set(t.tzid, t) }
      const all = cal.getAllSubcomponents('vevent').map(c => new ICAL.Event(c, { strictExceptions: false })), main = all.filter(e => !e.isRecurrenceException()), byId = new Map(main.map(e => [e.uid, e]))
      for (const x of all) if (x.isRecurrenceException()) { const m = byId.get(x.uid); if (m) m.relateException(x); else main.push(x) } // an odd one out whose series is not here
      for (const e of main) try {
        const p = e.component.getFirstProperty('dtstart'), zone = p?.getFirstParameter('tzid'); if (!e.startDate || e.component.getFirstPropertyValue('status') === 'CANCELLED') continue
        const add = (x: ICAL.Event, s: ICAL.Time, f: ICAL.Time, rid = '') => { if (x.component.getFirstPropertyValue('status') === 'CANCELLED') return; if (s.isDate && f.compare(s) <= 0) { f = s.clone(); f.addDuration(ICAL.Duration.fromSeconds(86400)) } if (f.compare(a) <= 0 && s.compare(a) < 0 || s.compare(b) >= 0) return; const z = x.component.getFirstProperty('dtstart')?.getFirstParameter('tzid') || zone, link = String(x.component.getFirstPropertyValue('url') ?? ''); out.push({ id: JSON.stringify([href, x.uid, rid]), title: x.summary || 'Untitled', start: say(s, z), end: say(f, z), ...(x.location && { place: x.location.slice(0, 500) }), ...(x.description && { about: x.description.slice(0, 4000) }), ...(/^https?:/.test(link) && { link }), ...(rid && { repeats: true }) }) }
        if (!e.isRecurring()) { add(e, e.startDate, e.endDate); continue }
        const it = e.iterator(); for (let n = 0, t = it.next(); t && n < 20_000 && out.length < 5000; n++, t = it.next()) { const o = e.getOccurrenceDetails(t); if (o.startDate.compare(b) >= 0 && t.compare(b) >= 0) break; add(o.item, o.startDate, o.endDate, o.recurrenceId.toString()) }
      } catch { /* one odd event does not spoil the rest */ }
    }
  }
  return out
}
export const nameOf = (data: string) => /^X-WR-CALNAME[^:\n]*:(.+)$/im.exec(data)?.[1].trim().replace(/\\([,;\\])/g, '$1').slice(0, 100) ?? ''

/** The same, in a thread of its own that is stopped if a calendar is made to take forever. */
export const read = (l: Piece[], from: string, to: string) => new Promise<Happening[]>((ok, no) => {
  const w = new Worker(new URL(import.meta.url), { workerData: { job: WORK, l, from, to }, resourceLimits: { maxOldGenerationSizeMb: 256 } }), t = setTimeout(() => { void w.terminate(); no(new Error('That calendar took too long to read.')) }, 10_000)
  w.once('message', m => { clearTimeout(t); ok(m); void w.terminate() }); w.once('error', () => { clearTimeout(t); no(new Error('That calendar could not be read.')) })
})
if (!isMainThread && workerData?.job === WORK) parentPort!.postMessage(spread(workerData.l, workerData.from, workerData.to))

// ---------------------------------------------------------------- writing
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], stamp = (iso: string) => iso.replace(/[-:]/g, '').slice(0, 13) + '00'
/** A zone written out, worked out from when its clocks change in one year. That year must be before the first event, or nothing says what holds until the first change. */
function zoneBlock(zone: string, year: number) {
  const pm = (m: number) => `${m < 0 ? '-' : '+'}${two(Math.floor(Math.abs(m) / 60))}${two(Math.abs(m) % 60)}`, base = offset(zone, Date.UTC(year, 0, 1)), out = ['BEGIN:VTIMEZONE', 'TZID:' + zone]; let was = base, any = false
  for (let h = 0; h < 366 * 24; h++) { const at = Date.UTC(year, 0, 1, h), now = offset(zone, at); if (now === was) continue
    const d = new Date(at + was * 60_000), n = Math.ceil(d.getUTCDate() / 7), last = d.getUTCDate() + 7 > new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(), kind = now > was ? 'DAYLIGHT' : 'STANDARD'
    out.push('BEGIN:' + kind, 'DTSTART:' + stamp(d.toISOString().replace(/^\d{4}/, String(year))), `RRULE:FREQ=YEARLY;BYMONTH=${d.getUTCMonth() + 1};BYDAY=${last ? -1 : n}${DAYS[d.getUTCDay()]}`, 'TZOFFSETFROM:' + pm(was), 'TZOFFSETTO:' + pm(now), 'END:' + kind); was = now; any = true }
  if (!any) out.push('BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:' + pm(base), 'TZOFFSETTO:' + pm(base), 'END:STANDARD')
  return [...out, 'END:VTIMEZONE'].join('\r\n')
}
function setWhen(c: ICAL.Component, name: 'dtstart' | 'dtend', v: string, zone: string, keep: string) {
  c.removeAllProperties(name); const p = new ICAL.Property(name)
  if (v.length === 10) { p.resetType('date'); p.setValue(ICAL.Time.fromDateString(v)) } else if (keep) { p.setParameter('tzid', keep); p.setValue(ICAL.Time.fromDateTimeString(v.slice(0, 16) + ':00')) } else p.setValue(ICAL.Time.fromDateTimeString(moment(v, zone).toISOString().slice(0, 19) + 'Z'))
  c.addProperty(p); void zone
}
function dress(c: ICAL.Component, w: Wish, zone = '') {
  const put = (k: string, v?: string) => { if (v) c.updatePropertyWithValue(k, v); else c.removeAllProperties(k) }
  put('summary', w.title); put('location', w.place); put('description', w.about); setWhen(c, 'dtstart', w.start, w.zone, zone); c.removeAllProperties('duration'); setWhen(c, 'dtend', w.end, w.zone, zone)
  c.updatePropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(), true)); c.updatePropertyWithValue('last-modified', ICAL.Time.fromJSDate(new Date(), true)); c.updatePropertyWithValue('sequence', Number(c.getFirstPropertyValue('sequence') ?? 0) + 1)
}
export function fresh(uid: string, w: Wish) {
  const keep = w.every && w.start.length > 10 ? w.zone : '', root = new ICAL.Component(['vcalendar', [], []]); root.updatePropertyWithValue('version', '2.0'); root.updatePropertyWithValue('prodid', '-//Pagebind//EN')
  if (keep) root.addSubcomponent(new ICAL.Component(ICAL.parse(zoneBlock(keep, Number(w.start.slice(0, 4)) - 1))))
  const e = new ICAL.Component('vevent'); e.updatePropertyWithValue('uid', uid); dress(e, w, keep); if (w.every) e.addPropertyWithValue('rrule', ICAL.Recur.fromString(`FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[w.every]}`)); root.addSubcomponent(e); return root.toString() + '\r\n'
}
const shift = (v: string, minutes: number) => new Date(Date.parse(v.slice(0, 16) + 'Z') + minutes * 60_000).toISOString().slice(0, 16)
/** Change an event in its file, or only one of a series. A null wish takes it out. Returns null when nothing is left. */
export function change(data: string, uid: string, rid: string, all: boolean, w: Wish | null): string | null {
  const root = new ICAL.Component(ICAL.parse(data)), l = root.getAllSubcomponents('vevent').filter(c => c.getFirstPropertyValue('uid') === uid), main = l.find(c => !c.getFirstProperty('recurrence-id')), over = rid ? l.find(c => String(c.getFirstPropertyValue('recurrence-id') ?? '') === rid) : undefined
  if (!main && !over) throw new Error('That event is not there any more.')
  const start = main?.getFirstProperty('dtstart'), zone = start?.getFirstParameter('tzid') ?? ''
  if (rid && !all && main) {
    const time = ICAL.Time.fromString(rid, start!)
    if (!w) { if (over) root.removeSubcomponent(over); const p = new ICAL.Property('exdate'); if (time.isDate) p.resetType('date'); if (zone) p.setParameter('tzid', zone); p.setValue(time); main.addProperty(p) }
    else { const c = over ?? new ICAL.Component(ICAL.helpers.clone(main.toJSON(), true)); if (!over) { for (const k of ['rrule', 'rdate', 'exdate', 'exrule']) c.removeAllProperties(k); const p = new ICAL.Property('recurrence-id'); if (time.isDate) p.resetType('date'); if (zone) p.setParameter('tzid', zone); p.setValue(time); c.addProperty(p); root.addSubcomponent(c) } dress(c, w) }
    return root.toString()
  }
  if (!w) { l.forEach(c => root.removeSubcomponent(c)); return root.getFirstSubcomponent('vevent') ? root.toString() : null }
  const c = main ?? over!
  if (rid && all) { // the whole series: its first day stays, only its hours and words change
    const s = c.getFirstPropertyValue('dtstart') as ICAL.Time, one = ICAL.Time.fromString(rid, start!), day = `${s.year}-${two(s.month)}-${two(s.day)}`, timed = w.start.length > 10 && !s.isDate, here = timed ? zone && known(zone) ? moment(w.start, w.zone).getTime() + offset(zone, moment(w.start, w.zone).getTime()) * 60_000 : one.zone === ICAL.Timezone.utcTimezone ? moment(w.start, w.zone).getTime() : Date.parse(w.start + 'Z') : 0
    const long = Math.round((Date.parse(w.end.slice(0, 16) + (w.end.length > 10 ? 'Z' : 'T00:00Z')) - Date.parse(w.start.slice(0, 16) + (w.start.length > 10 ? 'Z' : 'T00:00Z'))) / 60_000)
    if (timed !== !s.isDate) throw new Error('A whole series cannot be switched between a time and all day here.')
    if (timed) { const moved = Math.round((here - Date.parse(`${rid.slice(0, 16)}Z`)) / 60_000), a = shift(`${day}T${two(s.hour)}:${two(s.minute)}`, moved); if (a.slice(0, 10) !== day) throw new Error('Move one of them at a time to another day, or change the series in its own calendar.')
      if (moved) for (const x of l) for (const k of ['exdate', 'recurrence-id']) for (const p of x.getAllProperties(k)) { const v = p.getValues().map((t: any) => { const n = t.clone(); n.adjust(0, 0, moved, 0); return n }); if (v.length > 1) p.setValues(v); else p.setValue(v[0]) }
      const utc = !zone && s.zone === ICAL.Timezone.utcTimezone; dress(c, { ...w, start: a, end: shift(a, long), zone: utc ? 'UTC' : w.zone }, zone || (utc ? '' : 'floating')); if (!zone && !utc) for (const k of ['dtstart', 'dtend']) c.getFirstProperty(k)?.removeParameter('tzid') }
    else dress(c, { ...w, start: day, end: shift(day + 'T00:00', long).slice(0, 10) })
    return root.toString()
  }
  dress(c, w); return root.toString()
}
