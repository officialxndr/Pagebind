// With HIDDEN=1 it opens no window: the same pages run in hidden Edge, whose engine the program uses, with a stand-in for the Windows side.
// Opens a window. Drives the built Windows program, with its own temporary profile: node tests/desktop.mjs [screenshot folder]
import { chromium } from 'playwright-core'
import { fork, spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-desk-')), PORT = 18995
const srv = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir + '/server', PAGEBIND_MODE: 'sync' }, silent: true })
const hidden = !!process.env.HIDDEN, TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', json: 'application/json' }
const web = hidden && http.createServer((q, r) => { const f = path.join('dist/web', q.url.replace(/[?#].*/, '').replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[f.split('.').pop()] ?? 'application/octet-stream' }); r.end(d) }) }).listen(18990)
const app = !hidden && spawn(process.env.PAGEBIND_EXE ?? 'src-tauri/target/release/pagebind.exe', { env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: dir + '/profile', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9444' } })
const lan = hidden && Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))?.address // an address that is not this very device
let code = 0, b
try {
  if (hidden) { b = await chromium.launch({ channel: 'msedge' }); const c = await b.newContext({ viewport: { width: 1280, height: 840 } }); await c.addInitScript(() => { window.sent = []; window.__TAURI_INTERNALS__ = { invoke: async (c, a) => { window.sent.push([c, a?.url]); if (c === 'update_look') return ['9.9.9', '- Softer colours\n- Faster search']; if (c === 'update_get') throw 'no line' } } }); await (await c.newPage()).goto('http://localhost:18990/') }
  for (let i = 0; i < 60 && !b; i++) b = await chromium.connectOverCDP('http://127.0.0.1:9444').catch(() => new Promise(r => setTimeout(r, 200)))
  for (let i = 0; i < 50 && !b.contexts()[0]?.pages()[0]; i++) await new Promise(r => setTimeout(r, 200)) // The window can be reachable before its page is
  const p = b.contexts()[0].pages()[0], errors = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message))
  await p.getByLabel('Your name').fill('Ann'); await p.getByRole('button', { name: 'Start writing' }).click(); await p.locator('.title').waitFor(); await p.getByText('Only on this device').waitFor()
  await p.locator('.bn-editor').click(); await p.keyboard.type('Written before there was a server.'); await p.waitForTimeout(900); console.log('ok   works with no server')
  await p.getByText('Only on this device').click(); await p.getByLabel('Server address').fill(`${lan ?? 'localhost'}:${PORT}`); await p.getByRole('button', { name: 'Continue' }).click()
  if (lan) { await p.getByText('This connection is not encrypted.').waitFor(); if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'open-line.png') }); await p.getByRole('button', { name: 'Connect anyway' }).click(); console.log('ok   warns about an address that is not encrypted') }
  await p.getByLabel('Username').fill('ann'); await p.getByLabel(/Password/).fill('correct horse'); await p.getByRole('button', { name: 'Create account' }).click(); await p.locator('.panel', { hasText: 'Synced' }).waitFor(); if (lan) await p.getByText('Not encrypted.').waitFor(); console.log('ok   connects to a sync-only server')
  await p.getByLabel('Close settings').click(); await p.waitForTimeout(1500)
  if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'desktop.png') })
  const api = async (m, u, t, d) => (await fetch(`http://localhost:${PORT}/api/${u}`, { method: m, headers: { authorization: 'Bearer ' + t }, body: d && JSON.stringify(d) })).json()
  const { token } = await api('POST', 'login', '', { login: 'ann', password: 'correct horse' }), spaces = await api('GET', 'spaces', token); assert.equal(spaces.length, 1)
  const { HocuspocusProvider, HocuspocusProviderWebsocket } = await import('@hocuspocus/provider'), Y = await import('yjs')
  const ws = new HocuspocusProviderWebsocket({ url: `ws://localhost:${PORT}/sync` }), read = name => new Promise((ok, no) => { const document = new Y.Doc(), h = new HocuspocusProvider({ websocketProvider: ws, name, document, token, onSynced: () => ok(document) }); h.attach(); setTimeout(() => no(new Error('no sync')), 5000) })
  const space = await read('space:' + spaces[0].id), [pageId] = [...space.getMap('pages').keys()], text = (await read(`page:${spaces[0].id}:${pageId}`)).getXmlFragment('body').toString()
  assert.match(text, /before there was a server/); console.log('ok   earlier writing reached the server'); const mid = async l => { await l.waitFor(); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b] }, drag = async (x, y, X, Y) => { await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(100); await p.mouse.move(x + 8, y + 8, { steps: 3 }); await p.waitForTimeout(200); await p.mouse.move(X, Y, { steps: 12 }); await p.waitForTimeout(400); await p.mouse.up() }, till = async (f, want) => { let v; for (let i = 0; i < 60; i++) { v = await f(); if (v === want) return; await p.waitForTimeout(50) } assert.equal(v, want) }
  const make = async (kind, name) => { await p.getByLabel('New page or database').click(); await p.locator('.pop').last().getByRole('button', { name: kind, exact: true }).click(); await p.locator('.crumbs', { hasText: 'Untitled' }).waitFor(); await p.waitForTimeout(150); await p.locator('.title').fill(name) }
  await make('Page', 'Drag'); await p.locator('.bn-editor').click(); for (const w of ['one', 'two', 'three']) { await p.keyboard.type(w); await p.keyboard.press('Enter') }
  const block = t => p.locator('.bn-editor .bn-block-content', { hasText: t }).first(), words = async () => (await p.locator('.bn-editor .bn-block-content').allInnerTexts()).map(s => s.trim()).filter(Boolean).join(); await block('one').hover(); await p.waitForTimeout(500)
  const [gx, gy] = await mid(p.locator('.bn-side-menu [draggable=true]').first()), [, , f] = await mid(block('three')); await drag(gx, gy, f.x + 20, f.y + f.height - 1); await till(words, 'two,three,one'); console.log('ok   drags a block')
  await make('Database', 'Rows'); for (const w of ['a', 'b', 'c']) { await p.locator('.add-row').click(); await p.waitForTimeout(90); await p.keyboard.type(w); await p.keyboard.press('Enter') }
  const line = n => p.locator('.grid tbody tr', { has: p.locator(`input[value="${n}"]`) }), names = () => p.locator('.grid tbody .name input').evaluateAll(l => l.map(i => i.value).join()); await till(names, 'a,b,c'); await line('c').locator('.name').hover(); const [hx, hy] = await mid(line('c').locator('.row-grip')), [, ay] = await mid(line('a')); await drag(hx, hy, hx, ay - 6); await till(names, 'c,a,b'); console.log('ok   drags a row')
  if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'desktop-rows.png') })
  const back = p.getByLabel('Back', { exact: true }), on = p.getByLabel('Forward', { exact: true }), title = () => p.locator('.main .title').inputValue(); await back.click(); await till(title, 'Drag'); await on.click(); await till(title, 'Rows'); assert.ok(await on.isDisabled()); console.log('ok   goes back and forward')
  const tabs = () => p.locator('.page-tab').evaluateAll(l => l.map(t => t.querySelector('.tab-name > span:not(.emoji):not(.sr)')?.textContent ?? t.textContent).join()), key = k => p.keyboard.press(k)
  await till(tabs, 'Rows'); await key('Control+t'); await p.getByRole('heading', { name: 'New tab' }).waitFor(); if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'tabs-new.png') }); await p.locator('.blank-tab .item', { hasText: 'Drag' }).click(); await till(title, 'Drag'); await till(tabs, 'Rows,Drag')
  await p.locator('.tree a', { hasText: 'Rows' }).click({ modifiers: ['Control'] }); await till(tabs, 'Rows,Drag,Rows'); assert.equal(await title(), 'Drag'); await key('Control+Tab'); await till(title, 'Rows'); await key('Control+2'); await till(title, 'Drag'); await key('Control+w'); await till(tabs, 'Rows,Rows'); await key('Control+Shift+t'); await till(tabs, 'Rows,Drag,Rows'); await till(title, 'Drag')
  const [tx, ty] = await mid(p.locator('.page-tab').nth(1)), [, , t0] = await mid(p.locator('.page-tab').nth(0)); await drag(tx, ty, t0.x + 12, ty); await till(tabs, 'Drag,Rows,Rows'); await p.locator('.page-tab').nth(2).click({ button: 'middle' }); await till(tabs, 'Drag,Rows'); if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'tabs.png') })
  await p.locator('.tab-name', { hasText: 'Rows' }).click(); await till(title, 'Rows'); await back.click(); await till(title, 'Drag'); await p.reload(); await till(tabs, 'Drag,Rows'); await till(title, 'Drag')
  if (hidden) { await p.evaluate(() => sessionStorage.clear()); await p.goto('about:blank'); await p.goto('http://localhost:18990/'); await till(tabs, 'Drag,Rows'); await till(title, 'Drag') }
  console.log('ok   tabs: new, open, switch, close, reopen, move, kept')
  if (hidden) { await make('Page', 'Web'); await p.locator('.bn-editor').click(); await p.keyboard.type('https://example.org/x and'); await p.locator('.bn-editor a').click(); await till(() => p.evaluate(() => window.sent.map(String).join()), 'plugin:opener|open_url,https://example.org/x'); assert.equal(p.context().pages().length, 1); console.log('ok   a web link goes to the browser') }
  if (hidden) {
    await p.locator('.side').getByRole('button', { name: 'Update to 9.9.9' }).click(); await p.getByText('Pagebind 9.9.9 is ready.').waitFor(); assert.deepEqual(await p.locator('.update-news li').allInnerTexts(), ['Softer colours', 'Faster search']); if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'update.png') })
    await p.getByRole('button', { name: 'Update now' }).click(); await p.getByText('The update did not work.').waitFor(); assert.ok(await p.getByRole('button', { name: 'Update now' }).isEnabled()); assert.ok(await p.evaluate(() => window.sent.some(s => s[0] === 'update_get')))
    const looks = () => p.evaluate(() => window.sent.filter(s => s[0] === 'update_look').length); await p.getByLabel('Look for updates by itself').uncheck(); await p.goto('about:blank'); await p.goto('http://localhost:18990/'); await p.waitForTimeout(5000); assert.equal(await looks(), 0); console.log('ok   shows an update, tries it, and can stop looking')
  }
  assert.deepEqual(errors, [])
} catch (e) { console.log('FAIL', e.message); code = 1 }
app ? app.kill() : (await b?.close(), web.close()); srv.kill(); setTimeout(() => { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); process.exit(code) }, 1200)
