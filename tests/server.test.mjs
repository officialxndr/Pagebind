import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { fork, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as Y from 'yjs'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeleaf-')), PORT = 18420 + (process.pid % 500), B = `http://127.0.0.1:${PORT}`
let proc
const SPACE = 'aaaaaaaaaaaa', PAGE = 'bbbbbbbbbbbb'
const wait = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 40)) } throw new Error('timed out') }
const up = async (extra = {}) => { proc = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir, ...extra }, silent: true }); await wait(async () => (await fetch(B + '/api/info')).ok) }
const down = () => new Promise(r => { if (proc.exitCode !== null || !proc.connected) return r(); proc.once('exit', r); proc.send('stop') })
const api = async (m, p, token, body) => { const r = await fetch(`${B}/api/${p}`, { method: m, headers: { authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() } }
const socks = []
const join = (token, name, doc = new Y.Doc()) => { const ws = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${PORT}/sync` }); let denied = false; const p = new HocuspocusProvider({ websocketProvider: ws, name, document: doc, token, onAuthenticationFailed: () => (denied = true) }); p.attach(); const o = { doc, p, denied: () => denied, end: () => { p.destroy(); ws.destroy() } }; socks.push(o); return o }
let ann, bob, bobId

before(() => up())
after(async () => { socks.forEach(s => s.end()); await down(); fs.rmSync(dir, { recursive: true, force: true }); setTimeout(() => process.exit(), 100).unref() })

test('first run sets up one admin, once', async () => {
  assert.equal((await api('GET', 'info')).body.setup, true)
  assert.equal((await api('POST', 'setup', '', { login: 'ann', name: 'Ann', password: 'short' })).status, 400)
  const r = await api('POST', 'setup', '', { login: 'Ann', name: 'Ann', password: 'correct horse', device: 'Test' })
  ann = r.body.token; assert.ok(ann && r.body.user.admin)
  assert.equal((await api('POST', 'setup', '', { login: 'eve', name: 'Eve', password: 'evil horse' })).status, 409)
})
test('accounts and sign-in', async () => {
  assert.equal((await api('GET', 'me', 'nope')).status, 401)
  bobId = (await api('POST', 'users', ann, { login: 'bob', name: 'Bob', password: 'battery staple' })).body.id
  bob = (await api('POST', 'login', '', { login: 'bob', password: 'battery staple' })).body.token
  assert.ok(bob); assert.equal((await api('POST', 'users', bob, { login: 'x', name: 'x', password: 'xxxxxxxxx' })).status, 403)
  assert.equal((await api('GET', 'backups', bob)).status, 403)
  let s; for (let i = 0; i < 9; i++) s = (await api('POST', 'login', '', { login: 'ann', password: 'guess' + i })).status
  assert.equal(s, 429)
})
test('a person can change their own name', async () => {
  assert.equal((await api('POST', 'name', ann, { name: ' ' })).status, 400); assert.equal((await api('POST', 'name', '', { name: 'X' })).status, 401); await api('POST', 'name', ann, { name: 'Ann Lee' }); assert.equal((await api('GET', 'me', ann)).body.user.name, 'Ann Lee'); assert.ok((await api('GET', 'users', ann)).body.some(u => u.name === 'Bob')); await api('POST', 'name', ann, { name: 'Ann' })
})
test('two devices sync, and outsiders are kept out', async () => {
  assert.equal((await api('POST', 'spaces', ann, { id: SPACE })).status, 200)
  assert.equal((await api('POST', 'spaces', bob, { id: SPACE })).status, 403)
  const a = join(ann, `page:${SPACE}:${PAGE}`), b = join(ann, `page:${SPACE}:${PAGE}`)
  a.doc.getText('t').insert(0, 'hello'); await wait(() => b.doc.getText('t').toString() === 'hello')
  const out = join(bob, `page:${SPACE}:${PAGE}`); await wait(out.denied); assert.equal(out.doc.getText('t').toString(), '')
  for (const n of ['space:short', `page:${SPACE}`, `page:${SPACE}:${PAGE}:x`, 'other']) { const o = join(ann, n); await wait(o.denied) }
})
test('viewers read but cannot write; removed people lose access', async () => {
  await api('POST', `spaces/${SPACE}/members`, ann, { user: bobId, role: 'viewer' })
  const v = join(bob, `page:${SPACE}:${PAGE}`), a = join(ann, `page:${SPACE}:${PAGE}`)
  await wait(() => v.doc.getText('t').toString() === 'hello' && a.p.isSynced)
  v.doc.getText('t').insert(0, 'HACK'); await new Promise(r => setTimeout(r, 400)); assert.equal(a.doc.getText('t').toString(), 'hello')
  await api('DELETE', `spaces/${SPACE}/members/${bobId}`, ann); await wait(v.denied)
})
test('someone who can only look can suggest, beside the page and never in it', async () => {
  const text = (() => { const d = new Y.Doc(), g = new Y.XmlElement('blockGroup'), t = new Y.XmlText(); d.getXmlFragment('body').insert(0, [g]); g.insert(0, [t]); t.insert(0, 'an idea'); return Buffer.from(Y.encodeStateAsUpdate(d)).toString('base64') })(), go = (who, b) => api('POST', `spaces/${SPACE}/suggest`, who, b)
  const s = join(ann, 'space:' + SPACE); await wait(() => s.p.isSynced); const pages = s.doc.getMap('pages'), P = 'eeeeeeeeeeee', D = 'ffffffffffff', make = (id, o) => { const m = new Y.Map(); for (const [k, v] of Object.entries({ title: 'T', parent: null, order: 1, ...o })) m.set(k, v); pages.set(id, m) }; make(P, { kind: 'page' }); make(D, { kind: 'db' }); await new Promise(r => setTimeout(r, 200)); const n = pages.size
  assert.equal((await go(bob, { page: P, text })).status, 403); await api('POST', `spaces/${SPACE}/members`, ann, { user: bobId, role: 'viewer' })
  for (const [b, want] of [[{ page: D, text }, 404], [{ page: 'zzzzzzzzzzzz', text }, 404], [{ page: '../x', text }, 404], [{ page: P, text: 'AAAA' }, 400], [{ page: P }, 400]]) assert.equal((await go(bob, b)).status, want, JSON.stringify(b).slice(0, 60))
  assert.ok((await go(bob, { page: P, text })).status < 300); await wait(() => pages.size === n + 1); const [id, m] = [...pages].find(([, v]) => v.get('draft')); assert.equal(m.get('draft').of, P); assert.equal(m.get('by'), bobId); assert.equal(m.get('kind'), 'synced'); assert.equal(pages.get(P).get('title'), 'T')
  const t = join(ann, `page:${SPACE}:${id}`); await wait(() => t.doc.getXmlFragment('body').toString().includes('an idea')); const p = join(ann, `page:${SPACE}:${P}`); await wait(() => p.p.isSynced); assert.equal(p.doc.getXmlFragment('body').length, 0); assert.equal((await go(bob, { page: id, text })).status, 404); await api('DELETE', `spaces/${SPACE}/members/${bobId}`, ann)
})
test('files stay inside their space', async () => {
  const put = t => fetch(`${B}/api/files/${SPACE}/cccccccccccc`, { method: 'PUT', headers: { authorization: `Bearer ${t}`, 'content-type': 'image/png' }, body: 'PNG' })
  assert.equal((await put(bob)).status, 403); assert.equal((await put(ann)).status, 200)
  assert.equal(await (await fetch(`${B}/api/files/${SPACE}/cccccccccccc`, { headers: { authorization: `Bearer ${ann}` } })).text(), 'PNG')
  assert.equal((await fetch(`${B}/api/files/${SPACE}/cccccccccccc`)).status, 401)
  const raw = await fetch(B + '/..%2f..%2fpackage.json'); assert.ok(!(await raw.text()).includes('hocuspocus'))
})
test('content survives a restart, and a backup restores', async () => {
  const name = (await api('POST', 'backups', ann)).body.name; assert.ok(name)
  assert.equal((await api('GET', 'backups', ann)).body.list.length, 1)
  await down(); await up()
  let r = join(ann, `page:${SPACE}:${PAGE}`); await wait(() => r.doc.getText('t').toString() === 'hello'); r.end()
  socks.forEach(s => s.end()); await down()
  const run = f => spawnSync(process.execPath, ['dist/server/server.mjs', '--restore', f], { env: { ...process.env, PAGEBIND_DATA: dir } })
  assert.equal(run('package.json').status, 1)
  const copy = path.join(dir, 'copy.db'); fs.copyFileSync(path.join(dir, 'backups', name), copy); fs.writeFileSync(path.join(dir, 'homeleaf.db'), 'broken')
  assert.equal(run(copy).status, 0)
  await up({ PAGEBIND_MODE: 'sync' })
  r = join(ann, `page:${SPACE}:${PAGE}`); await wait(() => r.doc.getText('t').toString() === 'hello')
  assert.match(await (await fetch(B + '/')).text(), /sync server is running/)
})

test('Home Assistant options, private panel port, and the gateway check', async () => {
  await down(); const opt = path.join(dir, 'options.json'); fs.writeFileSync(opt, JSON.stringify({ mode: 'full', backup_hour: 5, ssl: false }))
  const P = PORT + 501, extra = { PAGEBIND_OPTIONS: opt, PAGEBIND_PANEL_PORT: P }
  await up({ ...extra, PAGEBIND_PANEL_FROM: '127.0.0.1' }); assert.equal((await (await fetch(`http://127.0.0.1:${P}/api/info`)).json()).mode, 'full')
  assert.equal((await api('GET', 'backups', ann)).body.hour, 5)
  await down(); await up(extra); await assert.rejects(fetch(`http://127.0.0.1:${P}/api/info`))
})

test('templates are shared, and only their author or an admin can remove one', async () => {
  const mine = { homeleaf: 1, name: 'Plan', icon: '🎯', about: 'x', root: 'r', pages: [{ id: 'r', kind: 'page' }], bodies: {} }, bobToken = (await api('POST', 'login', '', { login: 'bob', password: 'battery staple' })).body.token ?? bob
  assert.equal((await api('POST', 'templates', ann, { nope: 1 })).status, 400)
  const { body } = await api('POST', 'templates', ann, mine); assert.ok(body.id)
  assert.equal((await api('GET', 'templates', '')).status, 401)
  assert.equal((await api('GET', 'templates', bobToken)).body[0].name, 'Plan'); assert.equal((await api('GET', 'templates', bobToken)).body[0].mine, false)
  assert.equal((await api('DELETE', 'templates/' + body.id, bobToken)).status, 403)
  assert.deepEqual((await api('GET', 'templates/' + body.id, bobToken)).body, mine)
  assert.equal((await api('DELETE', 'templates/' + body.id, ann)).status, 200); assert.equal((await api('GET', 'templates/' + body.id, ann)).status, 404)
})
test('Unsplash settings belong to admins, and the key never comes back out', async () => {
  const bobToken = (await api('POST', 'login', '', { login: 'bob', password: 'battery staple' })).body.token ?? bob
  assert.equal((await api('POST', 'preview', '', { url: 'https://example.org' })).status, 401); for (const url of ['nope', 'file:///etc/passwd', 5]) assert.equal((await api('POST', 'preview', ann, { url })).status, 400); for (const url of [B, 'http://localhost/', 'http://192.168.1.1/']) assert.deepEqual(await api('POST', 'preview', ann, { url }), { status: 502, body: { error: 'The server could not read that page.' } })
  assert.deepEqual((await api('GET', 'unsplash', ann)).body, { ready: false, fixed: false })
  assert.equal((await api('PUT', 'unsplash', bobToken, { key: 'x'.repeat(30) })).status, 403)
  assert.equal((await api('POST', 'unsplash/search', ann, { q: 'lake' })).status, 409)
})
