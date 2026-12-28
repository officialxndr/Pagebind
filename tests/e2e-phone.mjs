// How it feels on a phone: a way back, sheets, rows that open, the tools above the keyboard. node tests/e2e-phone.mjs [screenshot folder]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(19460), { U, device, shot, step, finish } = K, { pc, newPage, row, poll } = await helpers(K)
await step('some pages', async () => { await newPage('Page', 'Long'); await pc.locator('.bn-editor').click(); for (let i = 0; i < 40; i++) { await pc.keyboard.type('Line ' + i); await pc.keyboard.press('Enter') } await newPage('Database', 'Jobs'); await row('Paint'); await row('Sweep'); await pc.waitForTimeout(1200) })
const m = await device({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }), btn = (n, o = m) => o.getByRole('button', { name: n, exact: typeof n === 'string' }), bar = m.locator('.bottom'), title = () => m.locator('.main .title').inputValue(), sheets = () => m.locator('.pop.sheet').count(), lit = () => bar.locator('[aria-current]').innerText()
const cdp = await m.context().newCDPSession(m); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } })
const swipe = async (x, y, to) => { const at = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); await at('touchStart', y); for (let i = 1; i <= 8; i++) { await at('touchMove', y + (to - y) * i / 8); await m.waitForTimeout(16) } await at('touchEnd') }
const open = async n => { await btn('Search', bar).tap(); await m.getByRole('textbox', { name: 'Search' }).fill(n); await m.locator('.hits button').first().tap(); await poll(title, n) }
await step('sign in, and the bar shows where you are', async () => {
  await m.goto(U); await m.getByLabel('Username').fill('ann'); await m.getByLabel(/Password/).fill('correct horse'); await btn('Sign in').tap(); await bar.waitFor()
  await btn('Home', bar).tap(); await m.locator('.home').waitFor(); await poll(lit, 'Home'); await btn('Calendar', bar).tap(); await m.locator('.agenda').waitFor(); await poll(lit, 'Calendar'); await open('Long'); await poll(lit, 'Pages')
})
await step('back goes to the last screen, then home', async () => {
  await open('Jobs'); await btn('Go back').tap(); await poll(title, 'Long'); await btn('Go back').tap(); await m.locator('.agenda').waitFor()
  await open('Long'); await m.waitForTimeout(300); await m.goto('about:blank'); await m.goto(U); await poll(title, 'Long'); await btn('Go back').tap(); await m.locator('.home').waitFor()
})
await step('nothing shows behind the clock', async () => {
  await open('Long'); await m.locator('.main').evaluate(e => { e.scrollTop = 400 }); await m.waitForTimeout(200); const s = await m.evaluate(() => { const c = getComputedStyle(document.querySelector('.app'), '::before'); return [c.height, c.position, +c.zIndex > +getComputedStyle(document.querySelector('.topbar')).zIndex] }); assert.deepEqual(s, ['59px', 'fixed', true]); assert.ok(await m.locator('.topbar').evaluate(e => e.getBoundingClientRect().top >= 58)); await shot(m, 'p-scrolled')
})
await step('menus rise from below and are pulled away', async () => {
  await btn('Page options').tap(); await m.waitForTimeout(350); assert.equal(await sheets(), 1); const b = await m.locator('.pop.sheet').boundingBox(); assert.equal(Math.round(b.width), 393); assert.equal(Math.round(b.y + b.height), 852); await shot(m, 'p-sheet')
  await swipe(196, b.y + 60, b.y + 85); await m.waitForTimeout(300); assert.equal(await sheets(), 1); await swipe(196, b.y + 12, b.y + 240); await poll(sheets, 0)
  await btn('Page options').tap(); await m.waitForTimeout(350); await m.touchscreen.tap(200, 90); await poll(sheets, 0)
  const y = 700; await btn('Page options').tap(); await m.waitForTimeout(350); await swipe(196, y, y - 300); await m.waitForTimeout(500); assert.ok(await m.locator('.pop.sheet').evaluate(e => e.scrollTop > 40)); assert.equal(await sheets(), 1); await swipe(196, 400, 480); await m.waitForTimeout(300); assert.equal(await sheets(), 1); await m.touchscreen.tap(200, 90); await poll(sheets, 0)
})
await step('a tap on a row opens it', async () => {
  await open('Jobs'); await m.locator('.grid .name-cell').first().tap(); await poll(title, 'Paint'); await btn('Go back').tap(); await poll(title, 'Jobs')
  await btn('New', m.locator('.ops')).tap(); await m.waitForTimeout(200); await m.keyboard.type('Mop'); await m.keyboard.press('Enter'); await poll(title, 'Mop'); await btn('Go back').tap(); await poll(() => m.locator('.grid .name input').evaluateAll(l => l.map(i => i.value).includes('Mop')), true); await shot(m, 'p-table')
})
await step('writing tools', async () => {
  // Someone who starts writing at once in a new page is not sent back to its title
  await btn('New', bar).tap(); await m.evaluate(() => new MutationObserver((_, o) => { const e = document.querySelector('.bn-editor'); if (e && !document.querySelector('.sheet')) { o.disconnect(); e.focus() } }).observe(document.body, { childList: true, subtree: true })); await btn('Page', m.locator('.sheet')).tap(); await poll(title, ''); await m.waitForTimeout(300); assert.ok(await m.evaluate(() => document.activeElement.matches('.bn-editor'))); await m.evaluate(() => document.activeElement.blur()); await bar.waitFor()
  await btn('New', bar).tap(); await btn('Page', m.locator('.sheet')).tap(); await poll(title, ''); await m.locator('.bn-editor').tap(); const tools = m.getByRole('toolbar', { name: 'Writing tools' }); await tools.waitFor(); assert.ok(await bar.isHidden())
  const kind = () => m.locator('.bn-editor .bn-block-content').first().getAttribute('data-content-type')
  await m.keyboard.type('milk'); await btn('To-do', tools).tap(); await poll(kind, 'checkListItem'); assert.equal(await btn('To-do', tools).getAttribute('aria-pressed'), 'true'); await btn('To-do', tools).tap(); await poll(kind, 'paragraph')
  await btn('Heading', tools).tap(); await poll(kind, 'heading'); await btn('Undo', tools).tap(); await poll(kind, 'paragraph')
  await btn('Bold', tools).tap(); await m.keyboard.type(' now'); await poll(() => m.locator('.bn-editor strong').innerText(), ' now'); await shot(m, 'p-tools')
  await m.keyboard.press('Enter'); await btn('Add a block', tools).tap(); await m.getByRole('option').first().waitFor(); await shot(m, 'p-slash'); await m.keyboard.press('Escape')
  await btn('Close the keyboard', tools).tap(); await tools.waitFor({ state: 'hidden' }); await bar.waitFor()
})
await step('settings are a list, and a tapped button does not stay lit', async () => {
  await btn('Home', bar).tap(); await btn('Settings', m.locator('.home')).tap(); const d = m.locator('dialog'); await d.getByRole('heading', { name: 'Settings' }).waitFor(); await btn('General', d).tap(); await d.getByRole('heading', { name: 'General' }).waitFor(); await btn('Settings', d).tap(); await btn('About', d).tap(); await d.getByRole('heading', { name: 'About Pagebind' }).waitFor(); await btn('Close settings').tap(); await d.waitFor({ state: 'hidden' })
  assert.equal(await m.evaluate(() => { const has = r => r.selectorText?.includes(':hover') || [...r.cssRules ?? []].some(has); return [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(has).length }), 0); assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
await finish()
