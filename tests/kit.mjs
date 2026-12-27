// Starts a server on its own port and data folder, and drives it with Chrome.
import { chromium, firefox, webkit } from 'playwright-core'
import { fork } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
export async function kit(PORT, extra = {}) {
  const shots = process.argv[2], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-e2e-')), U = `http://localhost:${PORT}/`, errors = [], pages = []
  let srv; const up = async () => { srv = fork('dist/server/server.mjs', { env: { ...process.env, PORT, PAGEBIND_DATA: dir, ...extra }, silent: true }); srv.stderr.on('data', d => console.log('SERVER', String(d))); for (let i = 0; i < 60; i++) { try { await fetch(U + 'api/info'); return } catch { await new Promise(r => setTimeout(r, 50)) } } }
  const down = () => new Promise(r => { srv.once('exit', r); srv.send('stop') })
  const b = process.env.ENGINE === 'webkit' ? await webkit.launch() : process.env.ENGINE === 'firefox' ? await firefox.launch() : await chromium.launch({ channel: process.env.CHANNEL ?? 'chrome' })
  const device = async o => { const c = await b.newContext(process.env.NOSW ? { ...o, serviceWorkers: 'block' } : o); // only Chrome lets a test stand in for servers the page cache asks
   if (process.env.DARK) await c.addInitScript(() => localStorage.setItem('homeleaf-look', '{"theme":"dark"}')); c.setDefaultTimeout(7000); const p = await c.newPage(); pages.push(p); p.on('pageerror', e => errors.push(e.stack)); p.on('console', m => m.type() === 'error' && !/interactive-widget|ERR_|WebSocket|400|401/.test(m.text()) && !/api\/pub\//.test(m.location().url) && errors.push(m.text() + ' ' + m.location().url)); return p }
  const shot = (p, n) => shots && p.screenshot({ path: path.join(shots, n + '.png') })
  const step = async (n, f) => { const t = Date.now(); try { await f(); console.log('ok  ', n, Date.now() - t + 'ms') } catch (e) { console.log('FAIL', n, '\n', e.message.slice(0, 900), (e.stack ?? '').match(/tests\/e2e[^)]*/g)?.join(' ')); for (const [i, p] of pages.entries()) await shot(p, `fail-${PORT}-${i}`)?.catch(() => {}); console.log(errors.join('\n').slice(0, 2500)); await b.close(); srv.kill(); process.exit(1) } }
  const finish = async () => { console.log(errors.length ? 'Page errors:\n' + [...new Set(errors)].join('\n').slice(0, 3000) : 'No page errors'); await b.close(); await down(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(errors.length ? 1 : 0) }
  await up(); return { U, up, down, device, shot, step, finish, errors }
}
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
