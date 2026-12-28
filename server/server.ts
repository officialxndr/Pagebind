import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Hocuspocus } from '@hocuspocus/server'
import { WebSocketServer } from 'ws'
import * as Y from 'yjs'
import { randomBytes } from 'node:crypto'
import { isMainThread } from 'node:worker_threads'
import { addAnswer, addDraft, answer, canSuggest, sharedAgenda, sharedCalendar, sharedForm, sharedPages, sharedSpace, sharedText, type Link } from './public.ts'
import { desk } from './mcp.ts'
import { preview } from './preview.ts'
import { Calendars, Oops, wish } from './calendars.ts'
import { SignInAgain } from './google.ts'
import { ID, Store, restore, type Role, type Session } from './db.ts'

const VERSION = '0.24.0'
const env = process.env
// Settings from before the app was renamed still work.
for (const k of Object.keys(env)) if (k.startsWith('HOMELEAF_')) env['PAGEBIND_' + k.slice(9)] ??= env[k]
// Inside Home Assistant, settings come from the app's configuration page.
if (env.PAGEBIND_OPTIONS && fs.existsSync(env.PAGEBIND_OPTIONS)) {
  const o = JSON.parse(fs.readFileSync(env.PAGEBIND_OPTIONS, 'utf8'))
  env.PAGEBIND_MODE = o.mode; env.PAGEBIND_BACKUP_HOUR = String(o.backup_hour ?? 3)
  if (o.ssl) { env.PAGEBIND_CERT = path.join('/ssl', path.basename(o.certfile)); env.PAGEBIND_KEY = path.join('/ssl', path.basename(o.keyfile)) }
}
const here = path.dirname(fileURLToPath(import.meta.url))
const MODE = env.PAGEBIND_MODE === 'sync' ? 'sync' : 'full' // full = web app + sync + backups, sync = no web app
const PORT = Number(env.PORT ?? 8420)
const DATA = path.resolve(env.PAGEBIND_DATA ?? 'data')
const WEB = path.resolve(env.PAGEBIND_WEB ?? path.join(here, '../web'))
const BACKUP_HOUR = Number(env.PAGEBIND_BACKUP_HOUR ?? 3)
const MAX_FILE = 25 * 1024 * 1024

const flag = process.argv.indexOf('--restore')
if (!isMainThread) { /* only here to read a calendar, see ics.ts */ } else if (flag > 0) {
  try { restore(DATA, path.resolve(process.argv[flag + 1] ?? '')); console.log('Backup restored. Start the server again.') }
  catch (e: any) { console.error('Nothing was changed. ' + e.message); process.exitCode = 1 }
} else start()

function start() {
  const store = new Store(DATA); store.sweep()
  const calendars = new Calendars(store.db, DATA, k => store.setting(k), (k, v) => store.setSetting(k, v), env.PAGEBIND_PREVIEW_PRIVATE === '1')

  // ---- live sync. "space:<id>" holds a space's page list and databases, "page:<space>:<id>" holds one page's text.
  const spaceOf = (name: string) => { const [kind, s, p, extra] = name.split(':'); return !extra && ID.test(s ?? '') && (kind === 'space' ? !p : kind === 'page' && ID.test(p ?? '')) ? s : null }
  const sync = new Hocuspocus({
    quiet: true, debounce: 800, maxDebounce: 5000,
    async onAuthenticate({ token, documentName, connectionConfig }) {
      const s = store.session(token), space = spaceOf(documentName)
      const role = s && space && store.role(space, s.user.id)
      if (!role) throw new Error('Not allowed')
      if (role === 'viewer') connectionConfig.readOnly = true
      return { user: s.user.id }
    },
    async onLoadDocument({ documentName, document }) {
      const data = store.loadDoc(documentName)
      if (data) Y.applyUpdate(document, data)
    },
    async onStoreDocument({ documentName, document }) { store.saveDoc(documentName, Y.encodeStateAsUpdate(document)) },
  })
  /** Access changed: drop live connections. Clients reconnect at once and are checked again. */
  const recheck = () => { for (const ws of wss.clients) ws.close(4205, 'Access changed') }

  // ---- HTTP
  class Fail extends Error { constructor(public status: number, msg: string) { super(msg) } }
  const body = (req: http.IncomingMessage, max: number) => new Promise<Buffer>((ok, no) => {
    const parts: Buffer[] = []; let n = 0
    req.on('data', d => { n += d.length; if (n > max) { no(new Fail(413, 'That is too large.')); req.pause() } else parts.push(d) })
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no)
  })
  const json = async (req: http.IncomingMessage) => { try { const v = JSON.parse((await body(req, 100_000)).toString() || '{}'); if (v && typeof v === 'object') return v } catch (e) { if (e instanceof Fail) throw e } throw new Fail(400, 'That request was not understood.') }
  const text = (v: unknown, what: string, min = 1, max = 80) => { if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw new Fail(400, min > 1 ? `${what} needs at least ${min} characters.` : `${what} is missing or too long.`); return v }

  // Slow down password guessing, per name and address.
  const tries = new Map<string, { n: number; until: number }>()
  const guard = (key: string) => { const t = tries.get(key); if (t && t.n >= 8 && t.until > Date.now()) throw new Fail(429, 'Too many attempts. Wait a few minutes and try again.') }
  const failed = (key: string) => { const t = tries.get(key); tries.set(key, { n: t && t.until > Date.now() ? t.n + 1 : 1, until: Date.now() + 5 * 60_000 }); if (tries.size > 5000) tries.clear() }

  type Ctx = { req: http.IncomingMessage; res: http.ServerResponse; s: Session; p: string[] }
  const admin = (c: Ctx) => { if (!c.s.user.admin) throw new Fail(403, 'Only an admin can do that.') }
  const inSpace = (c: Ctx, ...roles: Role[]) => { const r = store.role(c.p[0], c.s.user.id); if (!r || (roles.length && !roles.includes(r))) throw new Fail(403, 'You do not have access to do that here.') }
  const account = async (req: http.IncomingMessage) => {
    const b = await json(req)
    return { b, login: text(b.login, 'Username', 1, 40), name: text(b.name, 'Name'), password: text(b.password, 'The password', 8, 200) }
  }

  const open: Record<string, (req: http.IncomingMessage) => unknown> = {
    'GET info': () => ({ app: 'homeleaf', version: VERSION, mode: MODE, setup: store.needsSetup() }),
    'POST setup': async req => {
      const a = await account(req)
      if (!store.needsSetup()) throw new Fail(409, 'This server is already set up. Sign in instead.')
      const user = store.addUser(a.login, a.name, a.password, true)
      return { token: store.openSession(user.id, String(a.b.device ?? '')), user }
    },
    'POST login': async req => {
      const b = await json(req), login = text(b.login, 'Username', 1, 40), key = login.toLowerCase() + '|' + req.socket.remoteAddress
      guard(key)
      const user = store.checkPassword(login, text(b.password, 'The password', 1, 200))
      if (!user) { failed(key); throw new Fail(401, 'That username and password do not match.') }
      tries.delete(key)
      return { token: store.openSession(user.id, String(b.device ?? '')), user }
    },
  }
  // ---- public links: no account needed, only the link itself
  const docOf = (name: string) => { const live = sync.documents.get(name); if (live && !live.isLoading) return live as Y.Doc; const d = new Y.Doc(), data = store.loadDoc(name); if (data) Y.applyUpdate(d, data); return d }
  const shares = new Map<string, { until: number; pages: Map<string, any>; space?: string; files: Map<string, boolean> }>()
  const share = (l: Link) => { let s = shares.get(l.token); if (!s || s.until < Date.now()) { if (shares.size > 200) shares.clear(); shares.set(l.token, s = { until: Date.now() + 3000, pages: sharedPages(docOf('space:' + l.space), l.page), files: new Map() }) } if (!s.pages.size) throw new Fail(404, 'This page is no longer shared.'); return s }
  const counts = new Map<string, { n: number; until: number }>()
  /** No more than so many of one thing in a stretch of time. */
  const limit = (key: string, most: number, ms: number) => { const t = Date.now(); let c = counts.get(key); if (!c || c.until < t) { if (counts.size > 10_000) for (const [k, v] of counts) if (v.until < t) counts.delete(k); counts.set(key, c = { n: 0, until: t + ms }) } if (++c.n > most) throw new Fail(429, 'That is a lot at once. Wait a moment and try again.') }
  const visit = async (req: http.IncomingMessage, res: http.ServerResponse, token: string, what = '', id = '') => {
    const from = req.socket.remoteAddress ?? ''; limit('v' + from, 600, 60_000)
    const l = store.link(token); if (!l) throw new Fail(404, 'This link does not work any more.')
    if (['calendar', 'agenda'].includes(l.kind) !== (what === 'calendar.ics')) throw new Fail(404, what !== 'calendar.ics' ? 'This is the address of a calendar. Add it to a calendar app.' : 'Not found.')
    if (l.kind === 'agenda') { // the whole calendar of a space, with one person's own linked events if they asked for that
      const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), own = l.view && store.role(l.space, l.view) ? (await calendars.events(l.view, day(-60), day(400))).events : []
      if (req.method !== 'GET') throw new Fail(405, 'This can only be read.'); res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-cache' }); return void res.end(sharedAgenda(docOf('space:' + l.space), own)) }
    if (l.kind === 'calendar') { const c = req.method === 'GET' ? sharedCalendar(docOf('space:' + l.space), l.page, l.view) : null; if (c === null) throw new Fail(404, 'This calendar is no longer shared.'); res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-cache' }); return void res.end(c) }
    if (l.kind === 'form') {
      const form = sharedForm(docOf('space:' + l.space), l.page, l.view); if (!form || what) throw new Fail(404, 'This form is no longer shared.')
      if (req.method === 'GET') return { kind: 'form', ...form }
      limit('f' + from, 20, 10 * 60_000); limit('f' + token, 500, 60 * 60_000)
      const b = await json(req); if (b.website) return // a field people never see, so only a robot fills it in
      const a = answer(form, b); if (typeof a === 'string') throw new Fail(400, a)
      const c = await sync.openDirectConnection('space:' + l.space, {}); try { await c.transact(d => addAnswer(d as Y.Doc, l.page, a)) } finally { await c.disconnect() }
      return
    }
    if (req.method !== 'GET') throw new Fail(405, 'This page can only be read.')
    const s = share(l)
    if (!what) return { kind: 'page', id: l.space, page: l.page, space: s.space ??= sharedSpace(docOf('space:' + l.space), l.page, s.pages) }
    if (what === 'text') { if (!s.pages.has(id)) throw new Fail(404, 'That page is not shared.'); return { text: sharedText(docOf(`page:${l.space}:${id}`)) } }
    // A file is shared when a shared page shows it.
    if (!s.files.has(id)) { const ref = `hl-file:${l.space}/${id}`; s.files.set(id, [...s.pages.values()].some(p => JSON.stringify([p.cover, p.props]).includes(ref)) || [...s.pages.keys()].some(p => docOf(`page:${l.space}:${p}`).getXmlFragment('body').toString().includes(ref))) }
    const f = s.files.get(id) ? store.file(l.space, id) : undefined; if (!f) throw new Fail(404, 'File not found.')
    sendFile(res, f)
  }
  // ---- AI assistants, over the Model Context Protocol. They have their own keys, which open nothing else.
  const assistant = desk({
    spaces: k => store.spaces(k.user).filter(s => !k.space || s.id === k.space), doc: docOf,
    change: async (name, f) => { const c = await sync.openDirectConnection(name, {}); try { await c.transact(d => f(d as unknown as Y.Doc)) } finally { await c.disconnect() } },
  }, VERSION)
  const mcp = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const from = req.socket.remoteAddress ?? '', k = store.key((req.headers.authorization ?? '').replace(/^Bearer /i, '').trim())
    if (!k) { limit('k' + from, 60, 60_000); res.setHeader('www-authenticate', 'Bearer'); throw new Fail(401, 'This needs a Pagebind access key. Make one in Pagebind, under Settings, Connections.') }
    if (req.method !== 'POST') { res.setHeader('allow', 'POST'); throw new Fail(405, 'Send messages with POST.') }
    limit('m' + k.id, 600, 60_000); let m: any; const raw = await body(req, 2_000_000)
    try { m = JSON.parse(raw.toString()) } catch { m = null }
    const out = Array.isArray(m) ? (await Promise.all(m.slice(0, 50).map(x => assistant(k, x)))).filter(Boolean) : await assistant(k, m)
    if (!out || Array.isArray(out) && !out.length) return void res.writeHead(202).end()
    return out
  }
  const sendFile = (res: http.ServerResponse, f: { type: string; data: Uint8Array }) => { res.writeHead(200, { 'content-type': f.type, 'content-disposition': 'attachment', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=31536000, immutable' }); res.end(f.data) }
  // ---- Unsplash. The key stays on the server; browsers only ever see search results.
  const unsplashKey = () => env.PAGEBIND_UNSPLASH_KEY || store.setting('unsplash')
  const unsplash = async (path: string, key = unsplashKey()) => {
    if (!key) throw new Fail(409, 'Unsplash is not set up on this server yet.')
    let r: Response
    try { r = await fetch((env.PAGEBIND_UNSPLASH_API ?? 'https://api.unsplash.com/') + path, { headers: { authorization: 'Client-ID ' + key, 'accept-version': 'v1' }, signal: AbortSignal.timeout(10_000) }) } catch { throw new Fail(502, 'The server could not reach Unsplash.') }
    if (r.status === 401) throw new Fail(400, 'Unsplash did not accept that access key.')
    if (r.status === 403 || r.status === 429) throw new Fail(429, 'Unsplash allows a set number of searches each hour, and this server has used them. Try again later.')
    if (!r.ok) throw new Fail(502, 'Unsplash could not answer that.')
    return r.json() as Promise<any>
  }
  const routes: [string, RegExp, (c: Ctx) => unknown][] = [
    ['GET', /^me$/, c => ({ user: c.s.user, session: c.s.id, sessions: store.sessions(c.s.user.id) })],
    ['POST', /^name$/, async c => { store.setName(c.s.user.id, text((await json(c.req)).name, 'Name')) }],
    ['POST', /^password$/, async c => {
      const b = await json(c.req), key = 'pw|' + c.s.user.id
      guard(key)
      if (!store.checkPassword(c.s.user.login, text(b.current, 'Your current password', 1, 200))) { failed(key); throw new Fail(403, 'Your current password is not right.') }
      store.setPassword(c.s.user.id, text(b.password, 'The new password', 8, 200), c.s.id); recheck()
    }],
    ['DELETE', /^sessions\/(\w+)$/, c => { store.closeSession(c.s.user.id, c.p[0]); recheck() }],
    ['GET', /^users$/, () => store.users()],
    ['POST', /^users$/, async c => {
      admin(c); const a = await account(c.req)
      if (store.userByLogin(a.login)) throw new Fail(409, 'That username is taken.')
      return store.addUser(a.login, a.name, a.password, a.b.admin === true)
    }],
    ['DELETE', /^users\/(\w+)$/, c => { admin(c); if (c.p[0] === c.s.user.id) throw new Fail(400, 'You cannot remove yourself.'); store.removeUser(c.p[0]); recheck() }],
    ['GET', /^keys$/, c => store.keys(c.s.user.id)],
    ['POST', /^keys$/, async c => { const b = await json(c.req), space = b.space ? String(b.space) : ''; if (space && !store.role(space, c.s.user.id)) throw new Fail(400, 'Choose one of your spaces.'); if (store.keys(c.s.user.id).length >= 50) throw new Fail(400, 'Remove a key you no longer use first.'); return { key: store.addKey(c.s.user.id, text(b.name, 'The name').trim(), b.write === true, space) } }],
    ['DELETE', /^keys\/(\w+)$/, c => store.removeKey(c.s.user.id, c.p[0])],
    ['GET', /^spaces$/, c => store.spaces(c.s.user.id)],
    ['POST', /^spaces$/, async c => { const { id } = await json(c.req); if (!ID.test(id)) throw new Fail(400, 'Bad space id.'); if (!store.addSpace(id, c.s.user.id)) throw new Fail(403, 'That space belongs to someone else.') }],
    ['GET', /^spaces\/gone$/, c => store.dropped(c.s.user.id)],
    ['DELETE', /^spaces\/(\w+)$/, c => { inSpace(c, 'owner'); store.dropSpace(c.p[0], c.s.user.id, String(docOf('space:' + c.p[0]).getMap('meta').get('name') ?? 'Untitled space')); recheck() }],
    ['POST', /^spaces\/(\w+)\/back$/, c => { if (!store.bringBack(c.p[0], c.s.user.id)) throw new Fail(404, 'That space cannot be brought back any more.'); recheck() }],
    ['GET', /^spaces\/(\w+)\/members$/, c => { inSpace(c); return store.members(c.p[0]) }],
    ['POST', /^spaces\/(\w+)\/members$/, async c => {
      inSpace(c, 'owner'); const b = await json(c.req)
      if (!['owner', 'editor', 'viewer'].includes(b.role) || !store.users().some(u => u.id === b.user)) throw new Fail(400, 'Choose a person and a role.')
      if (b.user === c.s.user.id) throw new Fail(400, 'You cannot change your own role.')
      store.setMember(c.p[0], b.user, b.role); recheck()
    }],
    ['DELETE', /^spaces\/(\w+)\/members\/(\w+)$/, c => { const me = c.p[1] === c.s.user.id; if (me) inSpace(c); else inSpace(c, 'owner'); if (me && store.role(c.p[0], c.p[1]) === 'owner' && !(store.members(c.p[0]) as any[]).some(m => m.id !== c.p[1] && m.role === 'owner')) throw new Fail(400, 'You are its only owner. Make someone else an owner first, or delete the space.'); store.removeMember(c.p[0], c.p[1]); recheck() }],
    // Changes suggested by someone who can only look. They go beside the page, never into it.
    ['POST', /^spaces\/(\w+)\/suggest$/, async c => {
      inSpace(c); limit('s' + c.s.user.id, 20, 10 * 60_000); let b: any; try { b = JSON.parse((await body(c.req, 4_000_000)).toString()) } catch (e) { if (e instanceof Fail) throw e; throw new Fail(400, 'That request was not understood.') }
      const space = c.p[0], page = String(b?.page ?? ''); if (!ID.test(page) || !canSuggest(docOf('space:' + space), page)) throw new Fail(404, 'That page is not there any more.')
      const text = Buffer.from(String(b.text ?? ''), 'base64'), test = new Y.Doc(); try { Y.applyUpdate(test, text) } catch { throw new Fail(400, 'That request was not understood.') } if (!test.getXmlFragment('body').length) throw new Fail(400, 'There is nothing in it.')
      const id = randomBytes(10).toString('hex'), put = async (name: string, f: (d: Y.Doc) => void) => { const k = await sync.openDirectConnection(name, {}); try { await k.transact(d => f(d as unknown as Y.Doc)) } finally { await k.disconnect() } }
      await put(`page:${space}:${id}`, d => Y.applyUpdate(d, text)); await put('space:' + space, d => addDraft(d, page, id, { id: c.s.user.id, name: c.s.user.name }))
    }],
    ['GET', /^spaces\/(\w+)\/links$/, c => { inSpace(c, 'owner', 'editor'); return store.links(c.p[0]) }],
    ['POST', /^spaces\/(\w+)\/links$/, async c => {
      inSpace(c, 'owner', 'editor'); const b = await json(c.req), kind = ['form', 'calendar'].includes(b.kind) ? b.kind : 'page'
      if (b.kind === 'agenda') return store.addLink(c.p[0], 'agenda', 'agenda', b.own === true ? c.s.user.id : '')
      if (!ID.test(b.page) || kind !== 'page' && !ID.test(b.view)) throw new Fail(400, 'Choose a page to share.')
      return store.addLink(c.p[0], b.page, kind, kind === 'page' ? '' : b.view)
    }],
    ['DELETE', /^spaces\/(\w+)\/links\/([\w-]+)$/, c => { inSpace(c, 'owner', 'editor'); store.removeLink(c.p[0], c.p[1]); shares.delete(c.p[1]) }],
    ['GET', /^files\/(\w+)\/(\w+)$/, c => {
      inSpace(c); const f = store.file(c.p[0], c.p[1]); if (!f) throw new Fail(404, 'File not found.')
      sendFile(c.res, f)
    }],
    ['PUT', /^files\/(\w+)\/(\w+)$/, async c => {
      inSpace(c, 'owner', 'editor'); if (!ID.test(c.p[1])) throw new Fail(400, 'Bad file id.')
      const type = String(c.req.headers['content-type'] ?? ''), data = await body(c.req, MAX_FILE)
      store.saveFile(c.p[0], c.p[1], /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : 'application/octet-stream', data)
    }],
    // ---- linked calendars. Each person has their own.
    ['GET', /^calendars$/, c => calendars.list(c.s.user.id, c.s.user.admin)],
    ['POST', /^calendars\/events$/, async c => { limit('ce' + c.s.user.id, 300, 60_000); const b = await json(c.req); return calendars.events(c.s.user.id, String(b.from), String(b.to), b.now === true) }],
    ['POST', /^calendars\/link$/, async c => { limit('cl' + c.s.user.id, 30, 10 * 60_000); await calendars.follow(c.s.user.id, String((await json(c.req)).url ?? ''), c.s.user.admin) }],
    ['POST', /^calendars\/sign$/, async c => { limit('cl' + c.s.user.id, 30, 10 * 60_000); const b = await json(c.req), url = String(b.url ?? ''); if (!/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url)) throw new Fail(400, 'That is not an address.'); return calendars.sign(c.s.user.id, { url, user: text(b.user, 'The name', 1, 200), pass: text(b.pass, 'The app password', 1, 300) }, c.s.user.admin) }],
    ['GET', /^calendars\/home$/, c => { admin(c); return calendars.homes(c.s.user.id) }],
    ['POST', /^calendars\/home$/, async c => { admin(c); await calendars.addHome(c.s.user.id, String((await json(c.req)).ref ?? '')) }],
    ['PUT', /^calendars\/google$/, async c => { admin(c); const b = await json(c.req); if (!b.id) return calendars.setApp(null); if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(String(b.id).trim())) throw new Fail(400, 'A Client ID ends in .apps.googleusercontent.com.'); calendars.setApp({ id: String(b.id).trim(), secret: text(b.secret, 'The client secret', 6, 200).trim() }) }],
    ['POST', /^calendars\/google\/start$/, async c => { limit('cl' + c.s.user.id, 30, 10 * 60_000); return calendars.start(c.s.user.id, String((await json(c.req)).back ?? '')) }],
    ['POST', /^calendars\/google\/finish$/, async c => { const b = await json(c.req); return calendars.finish(String(b.state ?? ''), String(b.code ?? ''), c.s.user.id) }],
    ['POST', /^accounts\/(\w+)$/, c => calendars.again(c.s.user.id, c.p[0])],
    ['DELETE', /^accounts\/(\w+)$/, c => calendars.leave(c.s.user.id, c.p[0])],
    ['PUT', /^calendars\/(\w+)$/, async c => calendars.alter(c.s.user.id, c.p[0], await json(c.req))],
    ['DELETE', /^calendars\/(\w+)$/, c => calendars.drop(c.s.user.id, c.p[0])],
    ['POST', /^calendars\/(\w+)\/write$/, async c => { limit('cw' + c.s.user.id, 200, 60_000); const b = await json(c.req); await calendars.write(c.s.user.id, c.p[0], b.gone === true ? null : wish(b), String(b.id ?? ''), b.series === true) }],
    ['POST', /^preview$/, async c => {
      limit('p' + c.s.user.id, 60, 10 * 60_000); const { url } = await json(c.req); if (typeof url !== 'string' || url.length > 2000 || !/^https?:\/\/\S+$/i.test(url) || !URL.canParse(url)) throw new Fail(400, 'That is not a web address.')
      try { return await preview(url, env.PAGEBIND_PREVIEW_PRIVATE === '1') } catch { throw new Fail(502, 'The server could not read that page.') } // no reason given: it would say what is on the network
    }],
    ['GET', /^unsplash$/, () => ({ ready: !!unsplashKey(), fixed: !!env.PAGEBIND_UNSPLASH_KEY })],
    ['PUT', /^unsplash$/, async c => {
      admin(c); const { key } = await json(c.req)
      if (key) await unsplash('photos?per_page=1', text(key, 'The access key', 20, 200).trim())
      store.setSetting('unsplash', key ? key.trim() : '')
    }],
    ['POST', /^unsplash\/search$/, async c => {
      const b = await json(c.req), q = typeof b.q === 'string' ? b.q.trim().slice(0, 100) : '', page = Math.min(50, Math.max(1, Number(b.page) || 1))
      return unsplash(q ? `search/photos?per_page=24&orientation=landscape&content_filter=high&page=${page}&query=${encodeURIComponent(q)}` : `photos?per_page=24&page=${page}`)
    }],
    ['POST', /^unsplash\/used\/([\w-]{5,20})$/, async c => { await unsplash(`photos/${c.p[0]}/download`) }], // Unsplash asks to be told when a photo is chosen
    ['GET', /^templates$/, c => store.templates().map(({ author, ...t }) => ({ ...t, mine: author === c.s.user.id || c.s.user.admin }))],
    ['POST', /^templates$/, async c => {
      const data = await body(c.req, MAX_FILE); let t: any
      try { t = JSON.parse(data.toString()) } catch { throw new Fail(400, 'That is not a template.') }
      if (t?.homeleaf !== 1 || !Array.isArray(t.pages)) throw new Fail(400, 'That is not a template.')
      return { id: store.addTemplate(text(t.name, 'The template name', 1, 120), String(t.icon ?? '').length > 20 ? '' : String(t.icon ?? ''), String(t.about ?? '').slice(0, 300), c.s.user.id, data) }
    }],
    ['GET', /^templates\/(\w+)$/, c => { const d = store.template(c.p[0]); if (!d) throw new Fail(404, 'That template is gone.'); return JSON.parse(Buffer.from(d).toString()) }],
    ['DELETE', /^templates\/(\w+)$/, c => { const t = store.templates().find(t => t.id === c.p[0]); if (t && t.author !== c.s.user.id) admin(c); store.removeTemplate(c.p[0]) }],
    ['GET', /^backups$/, c => { admin(c); return { hour: BACKUP_HOUR, list: store.listBackups() } }],
    ['POST', /^backups$/, async c => { admin(c); return { name: await backup() } }],
    ['GET', /^backups\/((?:pagebind|homeleaf)-[\d-]+\.db)$/, c => {
      admin(c); const f = path.join(store.backups, c.p[0]); if (!fs.existsSync(f)) throw new Fail(404, 'That backup is gone.')
      c.res.writeHead(200, { 'content-type': 'application/vnd.sqlite3', 'content-length': fs.statSync(f).size }); fs.createReadStream(f).pipe(c.res)
    }],
  ]

  const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon' }
  const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; media-src 'self' blob: https:; connect-src 'self' blob: https://images.unsplash.com https://nominatim.openstreetmap.org; frame-src http: https:; font-src 'self' data:; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
  const web = (url: string, res: http.ServerResponse) => {
    if (MODE === 'sync') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Pagebind sync server is running. Enter this address in the Pagebind app under Settings, Sync.') }
    let file = path.join(WEB, url === '/' ? 'index.html' : url)
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      if (path.extname(url)) { res.writeHead(404); return res.end() }
      file = path.join(WEB, 'index.html')
      if (!fs.existsSync(file)) { res.writeHead(500, { 'content-type': 'text/plain' }); return res.end('The web app has not been built. Run: npm run build') }
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP, 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' })
    fs.createReadStream(file).pipe(res)
  }

  const handler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    try {
      res.setHeader('x-content-type-options', 'nosniff')
      const url = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname).replace(/\/{2,}/g, '/')
      if (!url.startsWith('/api/')) return req.method === 'GET' || req.method === 'HEAD' ? web(url, res) : void res.writeHead(405).end()
      // The desktop app calls from another origin. Requests carry a token, never a cookie, so any origin is safe.
      res.setHeader('access-control-allow-origin', '*')
      if (req.method === 'OPTIONS') return void res.writeHead(204, { 'access-control-allow-headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id', 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-max-age': '86400' }).end()
      const name = url.slice(5)
      let out: unknown
      const free = open[`${req.method} ${name}`], pub = /^pub\/([\w-]{20,60})(?:\/(?:(text|files)\/(\w+)|(calendar\.ics)))?$/.exec(name)
      if (free) out = await free(req)
      else if (name === 'google/back' && req.method === 'GET') { // Google sends people back here when this very computer is the server
        const q = new URL(req.url!, 'http://x').searchParams; let said = 'You can close this page and go back to Pagebind.', ok = true; try { if (q.get('error')) throw new Error('You did not allow it, so nothing was linked.'); await calendars.finish(q.get('state') ?? '', q.get('code') ?? '') } catch (e: any) { ok = false; said = e.message }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); return void res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Pagebind</title><body style="font:17px system-ui;display:grid;place-content:center;min-height:90vh;text-align:center;padding:20px"><h1 style="font-size:24px">${ok ? 'Your Google calendars are linked' : 'That did not work'}</h1><p>${said.replace(/[<>&]/g, '')}</p>`)
      }
      else if (name === 'mcp') out = await mcp(req, res)
      else if (pub) out = await visit(req, res, pub[1], pub[2] ?? pub[4], pub[3])
      else {
        const s = store.session((req.headers.authorization ?? '').replace(/^Bearer /, ''))
        if (!s) throw new Fail(401, 'Sign in first.')
        const r = routes.find(([m, re]) => m === req.method && re.test(name))
        if (!r) throw new Fail(404, 'Not found.')
        out = await r[2]({ req, res, s, p: name.match(r[1])!.slice(1) })
      }
      if (!res.headersSent) { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(out ?? { ok: true })) }
    } catch (e: any) {
      if (e instanceof Oops || e instanceof SignInAgain) e = new Fail(e instanceof Oops ? e.status : 409, e.message); else if (/^calendars|^accounts/.test((req.url ?? '').slice(5)) && !(e instanceof Fail) && e instanceof Error && !(e instanceof TypeError)) e = new Fail(502, e.message) // what another calendar said
      const known = e instanceof Fail || e instanceof URIError
      if (!known) console.error(e)
      if (res.headersSent) return void res.destroy()
      res.writeHead(e instanceof Fail ? e.status : known ? 400 : 500, { 'content-type': 'application/json', connection: 'close' })
      res.end(JSON.stringify({ error: known ? e.message : 'Something went wrong on the server. Its log has the details.' }))
    }
  }

  const cert = env.PAGEBIND_CERT, key = env.PAGEBIND_KEY
  const secure = !!cert && !!key
  const server = secure ? https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key) }, handler) : http.createServer(handler)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 })
  const live = (s: http.Server | https.Server) => s.on('upgrade', (req, socket, head) => wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req)))
  live(server)
  // Home Assistant's side panel reaches the app over plain http on a private port, and only from its own gateway.
  const panelPort = Number(env.PAGEBIND_PANEL_PORT ?? 0), gateway = env.PAGEBIND_PANEL_FROM ?? '172.30.32.2'
  const panel = panelPort ? http.createServer(handler) : null
  if (panel) { live(panel); panel.on('connection', c => { if ((c.remoteAddress ?? '').replace('::ffff:', '') !== gateway) c.destroy() }); panel.listen(panelPort) }
  wss.on('connection', (ws, req) => {
    const c = sync.handleConnection(ws as any, new Request(`http://x${req.url ?? '/'}`))
    ws.on('message', (d: Buffer) => c.handleMessage(new Uint8Array(d)))
    ws.on('pong', () => c.touch())
    ws.on('close', (code, reason) => c.handleClose({ code, reason: reason.toString() } as any))
    ws.on('error', () => ws.terminate())
  })
  const beat = setInterval(() => wss.clients.forEach(w => w.ping()), 25_000)

  // ---- nightly backup
  const backup = async () => { sync.flushPendingStores(); await new Promise(r => setTimeout(r, 300)); return store.backup() }
  let last = store.listBackups()[0]?.at ?? 0
  const nightly = setInterval(async () => {
    const d = new Date(); store.sweep()
    if (d.getHours() !== BACKUP_HOUR || Date.now() - last < 2 * 3600_000) return
    try { last = Date.now(); console.log('Backup saved:', await backup()) } catch (e) { console.error('Backup failed:', e) }
  }, 60_000)

  server.on('error', (e: any) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set PORT to another number.` : e.message); process.exit(1) })
  server.listen(PORT, () => console.log(`Pagebind ${VERSION} (${MODE === 'full' ? 'full server' : 'sync only'}) on ${secure ? 'https' : 'http'}://localhost:${(server.address() as any).port}, data in ${DATA}`))
  let stopping = false
  const stop = async () => {
    if (stopping) return; stopping = true
    clearInterval(beat); clearInterval(nightly); server.close(); panel?.close()
    for (const w of wss.clients) w.close(1001)
    setTimeout(() => process.exit(1), 8000).unref()
    await sync.destroy(); store.close(); process.exit(0)
  }
  process.on('SIGTERM', stop); process.on('SIGINT', stop)
  process.on('message', m => m === 'stop' && stop()) // Windows has no SIGTERM, so tests and launchers use this
}
