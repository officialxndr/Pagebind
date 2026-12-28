// What a public link gives away, checked on the raw answers.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as Y from 'yjs'
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeleaf-pub-')), PORT = 19000 + (process.pid % 500), B = `http://127.0.0.1:${PORT}/api/`, S = 'aaaaaaaaaaaa', id = c => c.repeat(12), socks = []
let proc, ann, bob, bobId, sp, page
const wait = async f => { for (let i = 0; i < 150; i++) { try { const v = await f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 40)) } throw new Error('timed out') }
const api = async (m, p, token, body, raw) => { const r = await fetch(B + p, { method: m, headers: { ...(token && { authorization: 'Bearer ' + token }), ...(raw && { 'content-type': 'image/png' }) }, body: raw ?? (body && JSON.stringify(body)) }); return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text() } }
const join = async name => { const ws = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${PORT}/sync` }), doc = new Y.Doc(), p = new HocuspocusProvider({ websocketProvider: ws, name, document: doc, token: ann }); p.attach(); socks.push(() => { p.destroy(); ws.destroy() }); await wait(() => p.isSynced); return doc }
const add = (pid, p) => { const m = new Y.Map(); for (const [k, v] of Object.entries({ title: '', order: 1, created: 1, updated: 1, ...p })) m.set(k, ['props', 'schema', 'views'].includes(k) ? new Y.Map(Object.entries(v)) : v); sp.getMap('pages').set(pid, m) }
const opened = b64 => { const d = new Y.Doc(); Y.applyUpdate(d, Buffer.from(b64, 'base64')); return d }, bytes = b64 => Buffer.from(b64, 'base64').toString('latin1')

before(async () => {
  proc = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir }, silent: true }); await wait(async () => (await fetch(B + 'info')).ok)
  ann = (await api('POST', 'setup', '', { login: 'ann', name: 'Ann', password: 'correct horse' })).body.token; bobId = (await api('POST', 'users', ann, { login: 'bob', name: 'Bob', password: 'battery staple' })).body.id; bob = (await api('POST', 'login', '', { login: 'bob', password: 'battery staple' })).body.token
  await api('POST', 'spaces', ann, { id: S }); sp = await join('space:' + S); page = await join(`page:${S}:${id('p')}`)
  sp.transact(() => {
    sp.getMap('people').set('annannannann', { id: 'annannannann', name: 'Ann Private', color: '#000' }); sp.getMap('notes').set('n', { id: 'n', page: id('p'), text: 'whispered remark' }); sp.getMap('threads:' + id('p')).set('t', 'margin remark')
    add(id('p'), { kind: 'page', title: 'Open page', parent: id('x'), by: 'annannannann', called: { Someone: { by: 'q' } }, links: [id('d'), id('x')] }); add(id('x'), { kind: 'page', title: 'Private parent', parent: null })
    add(id('s'), { kind: 'synced', title: 'Thrown up suggestion', parent: id('p'), draft: { of: id('p') } })
    add(id('t'), { kind: 'page', title: 'Thrown away', parent: id('p'), trashed: 5 })
    add(id('d'), { kind: 'db', title: 'List', parent: id('p'), autos: [{ name: 'hidden automation' }], schema: { rel: { id: 'rel', name: 'Rel', type: 'relation', order: 1 }, who: { id: 'who', name: 'Who', type: 'person', order: 2 }, mail: { id: 'mail', name: 'Mail', type: 'email', order: 3 }, pick: { id: 'pick', name: 'Pick', type: 'select', order: 4, options: [{ id: 'o1', name: 'One' }] }, go: { id: 'go', name: 'Go', type: 'button', order: 5, actions: [{ title: 'hidden action' }] } }, views: { [id('f')]: { id: id('f'), name: 'Form', type: 'form', order: 1, required: ['mail'], hidden: [] } } })
    add(id('r'), { kind: 'row', title: 'Row', parent: id('d'), props: { rel: [id('x'), id('r')] } })
  })
  page.transact(() => { const g = new Y.XmlElement('blockGroup'), b = new Y.XmlElement('button'), i = new Y.XmlElement('image'), t = new Y.XmlText(); page.getXmlFragment('body').insert(0, [g]); g.insert(0, [b, i, t]); b.setAttribute('actions', '[{"text":"button secret"}]'); i.setAttribute('url', `hl-file:${S}/${id('i')}`); t.insert(0, 'readable words', { comment: { threadId: 'thread9' }, bold: true }); t.insert(0, 'erased words'); t.delete(0, 12) })
  for (const f of ['i', 'j']) assert.equal((await api('PUT', `files/${S}/${id(f)}`, ann, null, Buffer.from('pic ' + f))).status, 200)
  await new Promise(r => setTimeout(r, 200))
})
after(async () => { socks.forEach(f => f()); await new Promise(r => { if (proc.exitCode !== null || !proc.connected) return r(); proc.once('exit', r); proc.send('stop') }); fs.rmSync(dir, { recursive: true, force: true }); setTimeout(() => process.exit(), 100).unref() })

test('only people who can edit make, see and remove links', async () => {
  const want = { page: id('p'), kind: 'page' }; assert.equal((await api('POST', `spaces/${S}/links`, '', want)).status, 401); assert.equal((await api('POST', `spaces/${S}/links`, bob, want)).status, 403)
  await api('POST', `spaces/${S}/members`, ann, { user: bobId, role: 'viewer' }); assert.equal((await api('POST', `spaces/${S}/links`, bob, want)).status, 403); assert.equal((await api('GET', `spaces/${S}/links`, bob)).status, 403)
  const a = await api('POST', `spaces/${S}/links`, ann, want); assert.match(a.body.token, /^[\w-]{32}$/); assert.equal((await api('POST', `spaces/${S}/links`, ann, want)).body.token, a.body.token); assert.equal((await api('DELETE', `spaces/${S}/links/${a.body.token}`, bob)).status, 403)
})
test('a shared page gives away itself and what is inside it, and nothing else', async () => {
  const { token } = (await api('POST', `spaces/${S}/links`, ann, { page: id('p'), kind: 'page' })).body, r = await api('GET', 'pub/' + token), d = opened(r.body.space), raw = bytes(r.body.space)
  assert.deepEqual([...d.getMap('pages').keys()].sort(), [id('d'), id('p'), id('r')]); assert.equal(d.getMap('pages').get(id('p')).get('parent'), null); assert.deepEqual(d.getMap('pages').get(id('r')).get('props').get('rel'), [id('r')])
  for (const w of ['Private', 'Thrown', 'remark', 'hidden automation', 'hidden action', 'Someone', 'annann']) assert.ok(!raw.includes(w), w)
  const t = await api('GET', `pub/${token}/text/${id('p')}`), text = opened(t.body.text).getXmlFragment('body').toString(); assert.match(text, /readable words/); assert.match(text, /bold/); for (const w of ['button secret', 'erased', 'thread9']) assert.ok(!bytes(t.body.text).includes(w), w)
  for (const x of ['x', 't', 's']) assert.equal((await api('GET', `pub/${token}/text/${id(x)}`)).status, 404)
  assert.equal((await api('GET', `pub/${token}/files/${id('i')}`)).body, 'pic i'); assert.equal((await api('GET', `pub/${token}/files/${id('j')}`)).status, 404); assert.equal((await api('POST', 'pub/' + token, '', { title: 'x' })).status, 405)
  assert.equal((await api('GET', 'pub/' + 'x'.repeat(32))).status, 404); await api('DELETE', `spaces/${S}/links/${token}`, ann); assert.equal((await api('GET', 'pub/' + token)).status, 404); assert.equal((await api('GET', `pub/${token}/text/${id('p')}`)).status, 404)
})
test('a shared row brings the names of its columns, not the other rows', async () => {
  const { token } = (await api('POST', `spaces/${S}/links`, ann, { page: id('r'), kind: 'page' })).body, d = opened((await api('GET', 'pub/' + token)).body.space), db = d.getMap('pages').get(id('d')); assert.deepEqual([...d.getMap('pages').keys()].sort(), [id('d'), id('r')]); assert.ok(db.get('schema').get('mail')); assert.equal(db.get('views').size, 0); assert.equal((await api('GET', `pub/${token}/text/${id('d')}`)).status, 404)
})
test('a shared form shows its questions, checks answers, and never shows rows', async () => {
  const { token } = (await api('POST', `spaces/${S}/links`, ann, { page: id('d'), kind: 'form', view: id('f') })).body, f = (await api('GET', 'pub/' + token)).body
  assert.deepEqual(f.fields.map(x => x.id), ['mail', 'pick']); assert.ok(!JSON.stringify(f).includes('Row')); for (const p of ['/text/' + id('d'), '/files/' + id('i')]) assert.equal((await api('GET', 'pub/' + token + p)).status, 404)
  assert.equal((await api('POST', 'pub/' + token, '', { title: 'No mail' })).status, 400); assert.equal((await api('POST', 'pub/' + token, '', { title: 'Zed', props: { mail: 'z@x.org', pick: 'made up', who: 'annannannann', __proto__: { a: 1 } } })).status, 400)
  assert.equal((await api('POST', 'pub/' + token, '', { title: 'Zed', kind: 'page', parent: null, props: { mail: 'z@x.org', pick: 'o1', who: 'annannannann' } })).status, 200)
  const row = await wait(() => [...sp.getMap('pages').values()].find(m => m.get('title') === 'Zed')); assert.equal(row.get('kind'), 'row'); assert.equal(row.get('parent'), id('d')); assert.deepEqual(row.get('props').toJSON(), { mail: 'z@x.org', pick: 'o1' })
  sp.getMap('pages').get(id('d')).set('trashed', 9); await wait(async () => (await api('GET', 'pub/' + token)).status === 404)
})
test('a calendar address gives names and dates, and nothing else', async () => {
  const d = id('k'), v = id('v'), long = 'Käse, Brot; und \\ '.repeat(8), put = (x, t, when, more) => add(id(x), { kind: 'row', title: t, parent: d, props: { on: when, sec: 'inner detail' }, ...more })
  sp.transact(() => { add(d, { kind: 'db', title: 'Plan', parent: null, schema: { on: { id: 'on', name: 'On', type: 'date', order: 1 }, sec: { id: 'sec', name: 'Sec', type: 'text', order: 2 } }, views: { [v]: { id: v, name: 'Cal', type: 'calendar', order: 1, date: 'on' } } }); put('1', 'All day', '2026-12-31'); put('2', 'Late', '2026-12-31T23:30'); put('3', long, '2027-02-01'); put('4', 'Undated', undefined); put('5', 'Binned', '2027-02-01', { trashed: 4 }); put('6', 'Two\nlines', '2027-02-01'); put('7', 'Odd', 'BEGIN:X'); put('8', 'Trip', '2027-03-01/2027-03-04'); put('9', 'Shift', '2027-03-01T22:00/2027-03-02T06:00') })
  assert.equal((await api('POST', `spaces/${S}/links`, ann, { page: d, kind: 'calendar' })).status, 400); const { token } = (await api('POST', `spaces/${S}/links`, ann, { page: d, kind: 'calendar', view: v })).body, url = `pub/${token}/calendar.ics`
  const r = await wait(async () => { const r = await api('GET', url); return r.body.includes?.('Late') && r }), flat = r.body.replace(/\r\n /g, '')
  assert.match(flat, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\nSUMMARY:All day/); assert.match(flat, /DTSTART:20261231T233000\r\nDTEND:20270101T003000/); assert.ok(flat.includes('SUMMARY:' + long.replace(/[\\;,]/g, '\\$&'))); assert.match(flat, /SUMMARY:Two\\nlines/); assert.match(flat, /DATE:20270301\r\nDTEND;VALUE=DATE:20270305\r\nSUMMARY:Trip/); assert.match(flat, /T220000\r\nDTEND:20270302T060000\r\nSUMMARY:Shift/); assert.equal(flat.match(/BEGIN:VEVENT/g).length, 6)
  for (const l of r.body.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l); for (const w of ['inner detail', 'Undated', 'Binned', 'Odd']) assert.ok(!r.body.includes(w), w)
  for (const p of ['pub/' + token, `pub/${token}/text/${d}`]) assert.equal((await api('GET', p)).status, 404); assert.equal((await api('POST', url, '', {})).status, 404)
  const pg = (await api('POST', `spaces/${S}/links`, ann, { page: id('p'), kind: 'page' })).body.token; assert.equal((await api('GET', `pub/${pg}/calendar.ics`)).status, 404); await api('DELETE', `spaces/${S}/links/${token}`, ann); assert.equal((await api('GET', url)).status, 404)
})
