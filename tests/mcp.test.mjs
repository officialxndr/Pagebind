// The address for AI assistants, driven by the official client.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeleaf-mcp-')), PORT = 19600 + (process.pid % 300), B = `http://127.0.0.1:${PORT}/api/`, S = 'a'.repeat(12), T = 'b'.repeat(12), open = []
let proc, ann, bob, bobId
const wait = async f => { for (let i = 0; i < 150; i++) { try { const v = await f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 40)) } throw new Error('timed out') }
const up = async () => { proc = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir }, silent: true }); await wait(async () => (await fetch(B + 'info')).ok) }, down = () => new Promise(r => { if (proc.exitCode !== null || !proc.connected) return r(); proc.once('exit', r); proc.send('stop') })
const api = async (m, p, token, body) => { const r = await fetch(B + p, { method: m, headers: { ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() } }
const key = async (who, write = true, space = '') => (await api('POST', 'keys', who, { name: 'Bot', write, space })).body.key
const client = async k => { const c = new Client({ name: 'test', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(B + 'mcp'), { requestInit: { headers: { Authorization: 'Bearer ' + k } } })); open.push(c); const use = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { bad: !!r.isError, text: r.content[0].text } }; return { c, use, ok: async (n, a) => { const r = await use(n, a); assert.ok(!r.bad, `${n}: ${r.text}`); return r.text }, no: async (n, a, re) => { const r = await use(n, a); assert.ok(r.bad, `${n} should fail: ${r.text}`); assert.match(r.text, re) } } }
const idIn = t => /id (\w+)/.exec(t)[1]
before(async () => { await up(); ann = (await api('POST', 'setup', '', { login: 'ann', name: 'Ann', password: 'correct horse' })).body.token; bobId = (await api('POST', 'users', ann, { login: 'bob', name: 'Bob', password: 'battery staple' })).body.id; bob = (await api('POST', 'login', '', { login: 'bob', password: 'battery staple' })).body.token; await api('POST', 'spaces', ann, { id: S }); await api('POST', 'spaces', ann, { id: T }) })
after(async () => { for (const c of open) await c.close(); await down(); fs.rmSync(dir, { recursive: true, force: true }); setTimeout(() => process.exit(), 100).unref() })

test('a key is needed, and opens nothing but this', async () => {
  const say = { jsonrpc: '2.0', id: 1, method: 'tools/list' }, k = await key(ann); assert.match(k, /^hlk_[\w-]{43}$/)
  for (const t of ['', 'hlk_wrong', ann]) assert.equal((await api('POST', 'mcp', t, say)).status, 401); for (const p of ['me', 'spaces', 'keys', 'users']) assert.equal((await api('GET', p, k)).status, 401)
  assert.equal((await api('GET', 'mcp', k)).status, 405); assert.equal((await api('POST', 'mcp', k, 5)).body.error.code, -32600); assert.equal((await api('POST', 'mcp', k, { ...say, method: 'nope' })).body.error.code, -32601)
  assert.ok(!JSON.stringify((await api('GET', 'keys', ann)).body).includes(k.slice(8))); assert.equal((await api('POST', 'keys', bob, { name: 'x', space: S })).status, 400); const id = (await api('GET', 'keys', ann)).body[0].id; await api('DELETE', 'keys/' + id, bob); assert.equal((await api('POST', 'mcp', k, say)).status, 200); await api('DELETE', 'keys/' + id, ann); assert.equal((await api('POST', 'mcp', k, say)).status, 401)
})
test('pages: write, read, change, find, trash', async () => {
  const a = await client(await key(ann)), { ok, no } = a; assert.equal(a.c.getServerVersion().name, 'pagebind'); assert.equal((await a.c.listTools()).tools.length, 12)
  await no('create_page', { title: 'X' }, /which space/); const garden = idIn(await ok('create_page', { space: S, title: 'Garden', icon: '🌱' }))
  const md = '## Beds\n\nDig the **north** bed with *care* and `spade` and ~~rake~~, see [the site](https://example.org/a).\n\n- one\n  - deeper\n- two\n\n1. first\n2. second\n\n- [ ] water\n- [x] weed\n\n> Quoted\n\n```js\nif (a) {\n  b()\n}\n```\n\n| Plant | Row |\n| --- | --- |\n| Kale | 2 |\n\n---\n\nLast [Garden](pagebind:' + garden + ') words'
  const id = idIn(await ok('create_page', { parent: garden, title: 'Beds', text: md })), t = await ok('read_page', { page: id }); assert.ok(t.replace(/^[\s\S]*?changed[^\n]*\n\n/, '') === md, t)
  await ok('add_to_page', { page: id, text: 'One more line' }); await ok('edit_text', { page: id, find: 'north', replace: 'south' }); assert.match(await ok('read_page', { page: id }), /\*\*south\*\* bed[\s\S]*One more line$/); await no('edit_text', { page: id, find: 'er', replace: 'x' }, /appear|not in/i); await no('edit_text', { page: id, find: 'absent', replace: 'x' }, /not in the page/)
  assert.match(await ok('search', { query: 'kale' }), new RegExp(id)); assert.match(await ok('search', { query: 'south bed' }), /Beds/); assert.match(await ok('list_pages', { parent: garden }), /Beds/); assert.match(await ok('read_page', { page: garden }), /Inside this page/); assert.ok((await ok('read_page', { page: garden })).includes(`[Beds](pagebind:${id})`))
  await ok('comment', { page: id, text: 'Nice' }); assert.match(await ok('read_page', { page: id }), /Comments:\n.*Nice/); await ok('update_page', { page: id, title: 'New beds' }); await no('update_page', { page: id, icon: '<b>' }, /emoji/); await no('update_page', { page: id, properties: { A: 1 } }, /Only items/)
  await ok('move_to_trash', { page: garden }); await no('read_page', { page: id }, /no such page/); assert.equal(await ok('search', { query: 'kale' }), 'Nothing matches.')
})
test('markdown that could do harm stays plain words', async () => {
  const { ok } = await client(await key(ann)), id = idIn(await ok('create_page', { space: S, title: 'H', text: '[a](javascript:alert(1)) <img src=x onerror=1> ![p](http://plain/x.png)\n\nsnake_case_name and 2 * 3 * 4' })), t = await ok('read_page', { page: id }); assert.match(t, /\[a\]\(javascript:alert\(1\)\) <img/); assert.match(t, /snake_case_name and 2 \* 3 \* 4/)
})
test('databases: make, add, check values, read back', async () => {
  const { ok, no } = await client(await key(ann)), db = idIn(await ok('create_database', { space: S, title: 'Tasks', properties: [{ name: 'Status', type: 'status' }, { name: 'Due', type: 'date' }, { name: 'Cost', type: 'number' }, { name: 'Tags', type: 'multi', options: ['Home', 'Work'] }, { name: 'Urgent', type: 'checkbox' }] }))
  const a = idIn(await ok('create_page', { parent: db, title: 'Fix tap', text: 'Drips', properties: { status: 'to do', Due: '2027-01-31', Cost: 40, Tags: ['home', 'Work'], Urgent: true } })); await ok('create_page', { parent: db, title: 'Paint', properties: { Due: '2027-02-01/2027-02-03' } })
  for (const [p, re] of [[{ Status: 'Nope' }, /To do, In progress, Done/], [{ Due: '2027-02-31' }, /date/], [{ Due: 'soon' }, /date/], [{ Due: '2027-01-05/2027-01-02' }, /end/], [{ Cost: 'lots' }, /number/], [{ Colour: 1 }, /There are: Status/]]) await no('update_page', { page: a, properties: p }, re)
  let t = await ok('read_database', { database: db }); assert.match(t, /2 items, 0 done/); assert.match(t, /"name":"Fix tap","Status":"To do","Due":"2027-01-31","Cost":40,"Tags":\["Home","Work"\],"Urgent":true/); await ok('update_page', { page: a, properties: { Status: 'Done', Cost: null } }); t = await ok('read_database', { database: db, where: { Status: 'done' } }); assert.match(t, /1 item, 1 done/); assert.match(t, /"Cost":null/); assert.match(await ok('read_database', { database: db, where: { Status: null } }), /1 item,[\s\S]*Paint/); assert.match(await ok('read_page', { page: a }), /Properties: .*Done[\s\S]*Drips/)
})
test('a key reaches no further than it says, or than its person', async () => {
  const w = await client(await key(ann)), one = idIn(await w.ok('create_page', { space: S, title: 'In S', text: 'secret kale' })), two = idIn(await w.ok('create_page', { space: T, title: 'In T' }))
  const only = await client(await key(ann, true, T)); await only.no('read_page', { page: one }, /no such page/); await only.no('search', { query: 'kale', space: S }, /no such space/i); assert.equal(await only.ok('search', { query: 'kale' }), 'Nothing matches.'); await only.ok('create_page', { title: 'No need to say where' }); await only.no('create_page', { title: 'x', space: S }, /no such space/i); await only.no('update_page', { page: one, title: 'x' }, /no such page/)
  const r = await client(await key(ann, false)); assert.ok((await r.c.listTools()).tools.every(t => t.annotations.readOnlyHint)); await r.no('move_to_trash', { page: two }, /only read/); await r.ok('read_page', { page: two })
  const b = await client(await key(bob)); await b.no('read_page', { page: one }, /no such page/); await api('POST', `spaces/${S}/members`, ann, { user: bobId, role: 'viewer' }); await b.ok('read_page', { page: one }); await b.no('add_to_page', { page: one, text: 'x' }, /only view/); await api('DELETE', `spaces/${S}/members/${bobId}`, ann); await b.no('read_page', { page: one }, /no such page/)
})
test('what was written is still there after a restart, and a new password ends the keys', async () => {
  const k = await key(ann), { ok } = await client(k), id = idIn(await ok('create_page', { space: S, title: 'Kept', text: 'still here' })); await down(); await up(); const again = await client(k); assert.match(await again.ok('read_page', { page: id }), /still here/)
  await api('POST', 'password', ann, { current: 'correct horse', password: 'another horse' }); assert.equal((await api('POST', 'mcp', k, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401)
})
