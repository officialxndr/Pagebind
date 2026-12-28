// Draws every icon from one mark: node scripts/icons.mjs. The same shape is Logo in src/App.tsx.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const BLUE = '#2452d6', MARK = '<rect x="15" y="9" width="10" height="46" rx="3.5"/><path d="M29 12a3 3 0 0 1 3-3h4a15.5 15.5 0 0 1 0 31h-4a3 3 0 0 1-3-3z"/>'
// The mark's middle is at 33.25, 32, so it is moved a little to sit in the centre.
const svg = (scale, round) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${round}" fill="${BLUE}"/><g fill="#fff" transform="translate(32 32) scale(${scale}) translate(-33.25 -32)">${MARK}</g></svg>\n`
const app = svg(0.78, 14.5), full = svg(0.62, 0) // phones cut the second one to their own shape
fs.writeFileSync('public/icon.svg', app)
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'chrome' }), p = await b.newPage()
const png = async (s, size, to) => { await p.setViewportSize({ width: size, height: size }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${s}`); await p.screenshot({ path: to, omitBackground: true }) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pagebind-icons-'))
await png(app, 192, 'public/icon-192.png'); await png(app, 512, 'public/icon-512.png'); await png(full, 512, 'public/icon-maskable.png'); await png(app, 1024, tmp + '/icon.png')
// iPhones round the corners themselves, and the App Store refuses an icon that could be see-through. Pictures without see-through parts are written without it.
for (const f of fs.readdirSync('src-tauri/icons/ios')) { const [, n, x] = /-([\d.]+)(?:x[\d.]+)?@(\d)x/.exec(f); await png(svg(0.72, 0), Math.round(n * x), 'src-tauri/icons/ios/' + f) }
await b.close()
execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'icon', tmp + '/icon.png', '-o', tmp + '/out'], { stdio: 'ignore' })
for (const f of fs.readdirSync('src-tauri/icons').filter(f => f !== 'ios')) if (fs.existsSync(`${tmp}/out/${f}`)) fs.copyFileSync(`${tmp}/out/${f}`, 'src-tauri/icons/' + f); else console.log('not redrawn:', f)
fs.rmSync(tmp, { recursive: true })
