// What a web page says about itself: its title, a line about it, and its pictures. Used for bookmarks.
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

export interface Preview { url: string; title: string; about: string; icon: string; image: string }
const MOST = 600_000, home = new net.BlockList()
for (const [ip, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) home.addSubnet(ip, n, 'ipv4')
// Of IPv6 only the public part is let through, without the ranges that wrap an IPv4 address.
const open6 = new net.BlockList(), odd6 = new net.BlockList(); open6.addSubnet('2000::', 3, 'ipv6'); odd6.addSubnet('2001::', 23, 'ipv6'); odd6.addSubnet('2001:db8::', 32, 'ipv6'); odd6.addSubnet('2002::', 16, 'ipv6'); odd6.addSubnet('3fff::', 20, 'ipv6')
/** The server stands inside someone's home or office, so it only ever looks at the open internet for them. */
export const isPublic = (ip: string) => net.isIPv4(ip) ? !home.check(ip, 'ipv4') : net.isIPv6(ip) && open6.check(ip, 'ipv6') && !odd6.check(ip, 'ipv6')

function get(url: URL, anywhere: boolean, until: number): Promise<{ to?: string; type: string; data: Buffer }> {
  return new Promise((done, fail) => {
    const host = url.hostname.replace(/^\[|\]$/g, ''), left = until - Date.now(), no = () => fail(new Error('That address cannot be read.'))
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || left <= 0 || !anywhere && (url.port || net.isIP(host) && !isPublic(host))) return no()
    // The name is looked up once, checked, and that same answer is what gets connected to.
    const lookup: net.LookupFunction = (name, o, cb) => dns.lookup(name, { all: true }, (e, l) => { if (e || !l.length || !anywhere && !l.every(a => isPublic(a.address))) return cb(e ?? new Error('private'), '', 4); if ((o as { all?: boolean }).all) (cb as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, l); else cb(null, l[0].address, l[0].family) })
    const q = (url.protocol === 'https:' ? https : http).get(url, { agent: false, lookup, headers: { accept: 'text/html,application/xhtml+xml', 'accept-language': 'en', 'accept-encoding': 'identity', 'user-agent': 'Mozilla/5.0 (compatible; Pagebind link preview)' } }, r => {
      const s = r.statusCode ?? 0, type = String(r.headers['content-type'] ?? ''), end = (x: { to?: string; data?: Buffer }) => { clearTimeout(timer); done({ type, data: Buffer.alloc(0), ...x }); r.destroy() }
      if (s >= 300 && s < 400 && r.headers.location) return end({ to: r.headers.location })
      if (s !== 200 || !/html/i.test(type)) return end({})
      const l: Buffer[] = []; let n = 0; r.on('data', (d: Buffer) => { l.push(d); n += d.length; if (n > MOST) end({ data: Buffer.concat(l) }) }); r.on('end', () => end({ data: Buffer.concat(l) })); r.on('error', no)
    }), timer = setTimeout(() => { q.destroy(); no() }, left)
    q.on('error', () => { clearTimeout(timer); no() })
  })
}
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', raquo: '»', laquo: '«' }
const words = (t = '') => t.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,8}));/gi, (all, d, x, n) => { if (n) return NAMED[n.toLowerCase()] ?? all; const c = d ? Number(d) : parseInt(x, 16); return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' ' }).replace(/\s+/g, ' ').trim()
/** The tags of a page's head, read once from front to back, so that no page can keep the server busy. */
function* tags(html: string): Generator<[name: string, inside: string]> {
  const low = html.toLowerCase(); let spent = 0
  for (let i = low.indexOf('<'); i >= 0 && spent < 100_000; i = low.indexOf('<', i)) {
    if (low.startsWith('<!--', i)) { i = low.indexOf('-->', i + 4); if (i < 0) return; continue }
    if (low.startsWith('</head', i) || low.startsWith('<body', i)) return
    const name = /^<(script|style|noscript|title|meta|link)(?=[\s>/])/.exec(low.slice(i, i + 12))?.[1]; if (!name) { i++; continue }
    let j = i + 1, q = ''; for (; j < html.length && j - i < 3000; j++) { const c = html[j]; if (q) { if (c === q) q = '' } else if (c === '"' || c === "'") q = c; else if (c === '>' || c === '<') break }
    if (html[j] !== '>') { i++; continue }
    if (name === 'meta' || name === 'link') { spent += j - i; yield [name, html.slice(i, j)]; i = j; continue }
    const end = low.indexOf('</' + name, j); if (end < 0) return
    if (name === 'title') yield [name, html.slice(j + 1, Math.min(end, j + 2000))]; i = end + 2
  }
}
/** Read the few tags that matter. The page is never run or shown. */
export function describe(html: string, at: string): Omit<Preview, 'url'> {
  const meta = new Map<string, string>(), icons: string[] = []; let title = ''
  for (const [name, t] of tags(html)) {
    if (name === 'title') { title ||= words(t); continue }
    const a = Object.fromEntries([...t.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(m => [m[1].toLowerCase(), words(m[2] ?? m[3] ?? m[4])]))
    if (name === 'link') { if (/(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(a.rel ?? '') && a.href) icons.push(a.href) } else { const k = (a.property ?? a.name ?? '').toLowerCase(); if (k && a.content && !meta.has(k)) meta.set(k, a.content) }
  }
  const pic = (u?: string) => { try { const x = u ? new URL(u, at) : null; return x?.protocol === 'https:' && x.href.length < 2000 ? x.href : '' } catch { return '' } }, first = (...k: string[]) => k.map(x => meta.get(x)).find(Boolean) ?? ''
  return { title: (first('og:title', 'twitter:title') || title).slice(0, 300), about: first('og:description', 'twitter:description', 'description').slice(0, 400), icon: pic(icons[0] ?? '/favicon.ico'), image: pic(first('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src')) }
}
export async function preview(address: string, anywhere = false): Promise<Preview> {
  let url = new URL(address); const until = Date.now() + 9000, blank = { url: address, title: '', about: '', icon: '', image: '' }
  for (let i = 0; i < 6; i++) {
    const r = await get(url, anywhere, until); if (r.to) { url = new URL(r.to, url); continue } if (!r.data.length) return blank
    const set = /charset=["']?([\w-]+)/i.exec(r.type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(r.data.subarray(0, 4096).toString('latin1'))?.[1] ?? 'utf-8'; let t: string; try { t = new TextDecoder(set).decode(r.data) } catch { t = r.data.toString() }
    return { url: address, ...describe(t, url.href) }
  }
  return blank
}
