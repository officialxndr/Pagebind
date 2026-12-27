// Asking other servers for things on someone's behalf, without letting that become a way into the home network.
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { isPublic } from './preview.ts'

export interface Answer { status: number; url: URL; headers: http.IncomingHttpHeaders; text: string }
export interface Ask { method?: string; headers?: Record<string, string>; body?: string; /** Also addresses inside the home or office. */ anywhere?: boolean; most?: number; ms?: number; /** Sent along only while the answer comes from the same site. */ login?: string }
const site = (h: string) => net.isIP(h) ? h : h.split('.').slice(-2).join('.')
export async function reach(address: string | URL, o: Ask = {}): Promise<Answer> {
  let url = new URL(address); const first = site(url.hostname), until = Date.now() + (o.ms ?? 20_000)
  for (let i = 0; i < 6; i++) {
    const r = await once(url, { ...o, login: site(url.hostname) === first ? o.login : undefined }, until)
    if (r.status >= 300 && r.status < 400 && r.headers.location) { const to = new URL(r.headers.location, url); if (url.protocol === 'https:' && to.protocol !== 'https:') break; url = to; continue }
    return r
  }
  throw new Error('That address keeps pointing elsewhere.')
}
function once(url: URL, o: Ask, until: number): Promise<Answer> {
  return new Promise((done, fail) => {
    const host = url.hostname.replace(/^\[|\]$/g, ''), left = until - Date.now(), no = (m = 'That address could not be reached.') => fail(new Error(m))
    if (!/^https?:$/.test(url.protocol) || left <= 0) return no()
    if (!o.anywhere && (net.isIP(host) ? !isPublic(host) : false)) return no('That address is inside a private network. An admin has to add it.')
    const lookup: net.LookupFunction = (name, l, cb) => dns.lookup(name, { all: true }, (e, a) => { if (e || !a.length || !o.anywhere && !a.every(x => isPublic(x.address))) return cb(e ?? new Error('private'), '', 4); if ((l as { all?: boolean }).all) (cb as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, a); else cb(null, a[0].address, a[0].family) })
    const body = o.body === undefined ? undefined : Buffer.from(o.body)
    const q = (url.protocol === 'https:' ? https : http).request(url, { method: o.method ?? 'GET', agent: false, lookup, headers: { 'accept-encoding': 'identity', 'user-agent': 'Pagebind', ...o.headers, ...(o.login && { authorization: 'Basic ' + Buffer.from(o.login).toString('base64') }), ...(body && { 'content-length': body.length }) } }, r => {
      const l: Buffer[] = []; let n = 0
      r.on('data', (d: Buffer) => { n += d.length; if (n > (o.most ?? 10_000_000)) { q.destroy(); clearTimeout(timer); return no('That calendar is too big.') } l.push(d) }); r.on('error', () => no())
      r.on('end', () => { clearTimeout(timer); done({ status: r.statusCode ?? 0, url, headers: r.headers, text: Buffer.concat(l).toString('utf8') }) })
    }), timer = setTimeout(() => { q.destroy(); no('That took too long to answer.') }, left)
    q.on('error', e => { clearTimeout(timer); no(e.message === 'private' ? 'That address is inside a private network. An admin has to add it.' : undefined) }); q.end(body)
  })
}
