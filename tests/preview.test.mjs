// What bookmarks read from web pages, and what the server refuses to look at.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { build } from 'esbuild'
const { outputFiles } = await build({ entryPoints: ['server/preview.ts'], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' })
const { describe, isPublic, preview } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

test('reads titles, words and pictures', () => {
  const d = describe(`<html><head><!-- <title>no</title> --><script>"<title>no</title>"</script><title>Plain &amp; simple</title><meta content="A &quot;fine&quot; page&#x2019;s words" property="og:description"><meta name=description content=other><link rel="shortcut icon" href="/i.png"><meta property='og:image' content='//cdn.example.org/p.jpg?a=1&amp;b=2'></head><body><title>no</title>`, 'https://example.org/a/b')
  assert.deepEqual(d, { title: 'Plain & simple', about: 'A "fine" page’s words', icon: 'https://example.org/i.png', image: 'https://cdn.example.org/p.jpg?a=1&b=2' })
  assert.deepEqual(describe('<p>nothing', 'https://example.org/'), { title: '', about: '', icon: 'https://example.org/favicon.ico', image: '' }); assert.equal(describe('<meta property="og:image" content="javascript:alert(1)">', 'https://example.org/').image, '')
  const t = Date.now(); describe('<meta '.repeat(90_000), 'https://example.org/'); for (const x of ['<!--', '<', '<title', '<title>', '<script>', '<meta "', '<meta a', '<link ' + 'a'.repeat(2900) + '>', '<meta ' + ' '.repeat(2900) + '>', '&#']) describe(x.repeat(Math.floor(600_000 / x.length)), 'https://example.org/'); assert.ok(Date.now() - t < 1500, 'slow page')
})
test('only the open internet counts as public', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.100.1.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', 'nope']) assert.ok(!isPublic(ip), ip)
  for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700::1111']) assert.ok(isPublic(ip), ip)
})
test('never reaches into the network it stands in', async () => {
  let hits = 0; const s = http.createServer((q, r) => { hits++; if (q.url === '/go') return r.writeHead(302, { location: '/page' }).end(); if (q.url === '/loop') return r.writeHead(302, { location: '/loop' }).end(); if (q.url === '/pic') return r.writeHead(200, { 'content-type': 'image/png' }).end('x'); r.writeHead(200, { 'content-type': 'text/html; charset=windows-1252' }).end(Buffer.from('<title>Caf\xe9</title>', 'latin1')) }); await new Promise(r => s.listen(0, r)); const at = s.address().port
  for (const u of [`http://127.0.0.1:${at}/`, `http://localhost:${at}/`, 'http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://192.168.0.1/', 'http://user:pw@example.org/', 'ftp://example.org/']) await assert.rejects(preview(u), u)
  assert.equal(hits, 0)
  assert.equal((await preview(`http://127.0.0.1:${at}/go`, true)).title, 'Café'); assert.equal((await preview(`http://localhost:${at}/pic`, true)).title, ''); assert.equal((await preview(`http://localhost:${at}/loop`, true)).title, ''); s.close(); s.closeAllConnections()
})
