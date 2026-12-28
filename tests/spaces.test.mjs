// Deleting a space, and that no old copy can bring it back: node --test tests/spaces.test.mjs
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagebind-spaces-')), PORT = 22400 + (process.pid % 400), B = `http://127.0.0.1:${PORT}/api/`, S = 'a'.repeat(12), T = 'b'.repeat(12)
let proc, ann, bob, bobId
const api = async (m, p, token, body) => { const r = await fetch(B + p, { method: m, headers: { ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) } }
const ids = async who => (await api('GET', 'spaces', who)).body.map(s => s.id), up = async () => { proc = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir }, silent: true }); for (let i = 0; i < 100; i++) { try { await fetch(B + 'info'); return } catch { await new Promise(r => setTimeout(r, 50)) } } }, down = () => new Promise(r => { if (proc.exitCode !== null || !proc.connected) return r(); proc.once('exit', r); proc.send('stop') })
before(async () => { await up(); ann = (await api('POST', 'setup', '', { login: 'ann', name: 'Ann', password: 'correct horse' })).body.token; bobId = (await api('POST', 'users', ann, { login: 'bob', name: 'Bob', password: 'battery staple' })).body.id; bob = (await api('POST', 'login', '', { login: 'bob', password: 'battery staple' })).body.token; for (const s of [S, T]) await api('POST', 'spaces', ann, { id: s }); await api('POST', `spaces/${S}/members`, ann, { user: bobId, role: 'editor' }) })
after(async () => { if (proc.connected) await down(); fs.rmSync(dir, { recursive: true, force: true }) })

test('only an owner can delete a space, and then nobody reaches it', async () => {
  const link = (await api('POST', `spaces/${S}/links`, ann, { kind: 'agenda' })).body.token; assert.equal((await fetch(`${B}pub/${link}/calendar.ics`)).status, 200)
  assert.equal((await api('DELETE', 'spaces/' + S, bob)).status, 403); assert.equal((await api('DELETE', 'spaces/' + 'c'.repeat(12), ann)).status, 403); assert.deepEqual(await ids(bob), [S])
  assert.equal((await api('DELETE', 'spaces/' + S, ann)).status, 200); assert.deepEqual(await ids(ann), [T]); assert.deepEqual(await ids(bob), []); assert.equal((await fetch(`${B}pub/${link}/calendar.ics`)).status, 404)
  for (const who of [ann, bob]) { assert.equal((await api('POST', 'spaces', who, { id: S })).status, 403, 'an old copy must not bring it back'); assert.equal((await api('GET', `spaces/${S}/members`, who)).status, 403) }
  assert.deepEqual((await api('GET', 'spaces/gone', bob)).body, []); assert.equal((await api('GET', 'spaces/gone', ann)).body[0].id, S)
  assert.equal((await api('POST', `spaces/${S}/back`, bob)).status, 404); assert.equal((await api('POST', `spaces/${S}/back`, ann)).status, 200); assert.deepEqual(await ids(ann), [S, T]); assert.deepEqual(await ids(bob), [S]); assert.equal((await api('GET', `spaces/${S}/members`, ann)).body.find(m => m.id === bobId).role, 'editor'); assert.equal((await fetch(`${B}pub/${link}/calendar.ics`)).status, 200)
})
test('leaving a space', async () => {
  assert.match((await api('DELETE', `spaces/${S}/members/${(await api('GET', 'me', ann)).body.user.id}`, ann)).body.error, /only owner/)
  assert.equal((await api('DELETE', `spaces/${S}/members/${(await api('GET', 'me', ann)).body.user.id}`, bob)).status, 403)
  assert.equal((await api('DELETE', `spaces/${S}/members/${bobId}`, bob)).status, 200); assert.deepEqual(await ids(bob), []); assert.deepEqual(await ids(ann), [S, T])
})
test('after 30 days it is removed for good, and only that one', async () => {
  await api('DELETE', 'spaces/' + S, ann); await down()
  let db = new DatabaseSync(path.join(dir, 'homeleaf.db')); const put = db.prepare('INSERT OR REPLACE INTO docs VALUES(?,?,?)'); for (const s of [S, T]) { put.run('space:' + s, new Uint8Array([0, 0]), 1); put.run(`page:${s}:p`, new Uint8Array([0, 0]), 1) } db.prepare('UPDATE gone SET at=?').run(Date.now() - 31 * 864e5); db.close()
  await up(); await down() // it clears up when it starts
  db = new DatabaseSync(path.join(dir, 'homeleaf.db')); assert.deepEqual(db.prepare('SELECT name FROM docs ORDER BY name').all().map(r => r.name), [`page:${T}:p`, 'space:' + T]); assert.deepEqual(db.prepare('SELECT id FROM spaces').all().map(r => r.id), [T]); db.close()
  await up(); assert.deepEqual((await api('GET', 'spaces/gone', ann)).body, []); assert.equal((await api('POST', `spaces/${S}/back`, ann)).status, 404); assert.equal((await api('POST', 'spaces', ann, { id: S })).status, 403); assert.deepEqual(await ids(ann), [T])
})
