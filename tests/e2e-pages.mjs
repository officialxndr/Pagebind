// Covers, blocks and templates: node tests/e2e-pages.mjs [folder for screenshots]
import http from 'node:http'
import assert from 'node:assert/strict'
import { kit, PNG } from './kit.mjs'
import { helpers } from './helpers.mjs'
// A stand-in for Unsplash, so tests need no key and no network.
const asked = [], PHOTO = { id: 'abcDEF12345', alt_description: 'a lake', color: '#446688', urls: { raw: 'https://images.unsplash.com/photo-1?ixid=x', small: 'https://images.unsplash.com/photo-1?w=400' }, user: { name: 'Kim Doe', links: { html: 'https://unsplash.com/@kim' } } }
const fake = http.createServer((q, r) => { asked.push(q.url); const ok = q.headers.authorization === 'Client-ID good-key-good-key-good'; r.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' }); r.end(JSON.stringify(!ok ? {} : q.url.startsWith('/search') ? { results: [PHOTO] } : q.url.includes('/download') ? {} : [PHOTO])) }).listen(18992)
const K = await kit(18993, { PAGEBIND_UNSPLASH_API: 'http://127.0.0.1:18992/' }), { U, device, shot, step, finish } = K
const { pc, pop, btn, slash, newPage, row, addProp, closePops, cell, addView, poll, val, says } = await helpers(K)
void [slash, row, addProp, cell, addView, poll, val, says]

await step('covers: Unsplash needs a key, then searches and credits', async () => {
  await pc.locator('.head').hover(); await btn('Add cover').click(); await btn('Unsplash', pop()).click(); await pc.getByLabel('Access key').fill('wrong-key-wrong-key-wrong'); await btn('Connect Unsplash').click(); await pc.getByText('did not accept').waitFor()
  await pc.getByLabel('Access key').fill('good-key-good-key-good'); await btn('Connect Unsplash').click(); await pc.getByLabel('Search Unsplash').fill('lake'); await pc.keyboard.press('Enter'); await pc.waitForTimeout(200); await shot(pc, 'cover-unsplash'); await pc.getByLabel(/Use photo: a lake/).click()
  await pc.locator('.credit', { hasText: 'Kim Doe' }).waitFor(); await pc.waitForTimeout(200); assert.ok(asked.some(u => u.includes('query=lake'))); assert.ok(asked.includes('/photos/abcDEF12345/download')); assert.match(await pc.locator('img.cover').getAttribute('src'), /images\.unsplash\.com\/photo-1\?ixid=x&w=1800/)
})
await step('covers: link, upload, remove', async () => {
  await pc.locator('.head').hover(); await btn('Change cover').click(); await btn('Link', pop()).click(); await pc.getByLabel('Picture address').fill('http://plain.example/a.png'); await btn('Use this picture').click(); await pc.getByText('starts with https').waitFor()
  await pc.getByLabel('Picture address').fill('https://images.unsplash.com/other.png'); await btn('Use this picture').click(); await pc.locator('img.cover[src*="other.png"]').waitFor(); assert.equal(await pc.locator('.credit').count(), 0)
  await btn('Change cover').click(); await btn('Upload', pop()).click(); await pc.locator('.cover-pick input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG }); await pc.locator('img.cover[src^="blob:"]').waitFor()
  await btn('Change cover').click(); await btn('Remove', pop()).click(); await pc.locator('.cover-box').waitFor({ state: 'detached' })
})
await step('a small database', async () => { await newPage('Database', 'Tasks'); for (const n of ['Slab', 'Walls']) await row(n); await btn('Status of Walls').click(); await btn('Done', pop()).click(); await addView('Dashboard'); await addView('Timeline') })
await step('columns, equations, embed', async () => {
  await newPage('Page', 'Blocks'); await pc.locator('.bn-editor').click(); await slash('2 col', '2 columns'); await pc.waitForTimeout(150); await pc.keyboard.type('Left side'); await pc.locator('.column').nth(1).click(); await pc.keyboard.type('Right side'); await pc.waitForTimeout(100)
  const [l, r] = [await pc.getByText('Left side').boundingBox(), await pc.getByText('Right side').boundingBox()]; assert.ok(r.x > l.x + 200 && Math.abs(r.y - l.y) < 6, JSON.stringify([l, r]))
  const below = () => pc.locator('.bn-editor > .bn-block-group > :last-child').click(); await below(); await pc.keyboard.type('After'); await pc.keyboard.press('Enter')
  await slash('equation', /^Equation/); await btn('Edit equation').click(); await pc.getByLabel('Equation, in LaTeX').fill('\\frac{a}{b}'); await pc.keyboard.press('Enter'); await pc.locator('.equation .katex').waitFor()
  await below(); await slash('embed', /^Embed/); await pc.getByLabel('Address to embed').fill('https://youtu.be/dQw4w9WgXcQ'); await btn('Embed').click(); await pc.locator('iframe[src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"]').waitFor(); await shot(pc, 'blocks')
})
await step('synced block shows the same text on two pages', async () => {
  await newPage('Page', 'One'); await pc.locator('.bn-editor').click(); await slash('synced', /^Synced block/); await pc.locator('.synced .bn-editor').click(); await pc.keyboard.type('Shared words'); await pc.waitForTimeout(1200)
  await newPage('Page', 'Two'); await pc.locator('.bn-editor').click(); await slash('Shared wo', /Synced: Shared words/); await pc.locator('.synced', { hasText: 'Shared words' }).waitFor(); await pc.locator('.synced .bn-editor').click(); await pc.keyboard.press('End'); await pc.keyboard.type(' changed'); await pc.waitForTimeout(1200); await pc.locator('.synced-tag', { hasText: '2 pages' }).waitFor(); await shot(pc, 'synced')
  await pc.locator('.node', { hasText: 'One' }).locator('a').click(); await pc.locator('.synced', { hasText: 'Shared words changed' }).waitFor()
})
await step('button block adds a row elsewhere', async () => {
  await newPage('Page', 'Launcher'); await pc.locator('.bn-editor').click(); await slash('button', /^Button/); await btn('Set up this button').click(); await btn('Add a step', pop()).click(); await pop().getByLabel(/^To/).selectOption({ label: 'Tasks' }); await pop().getByLabel('Name of the new row').fill('From a button'); await pc.keyboard.press('Enter'); await closePops(); await btn('New button').click(); await pc.locator('.toast', { hasText: 'Added to Tasks' }).waitFor()
})
await step('duplicate, and save as a template, file, and share', async () => {
  await pc.locator('.node', { hasText: 'Tasks' }).first().hover(); await pc.getByLabel('More for Tasks', { exact: true }).click(); await btn('Duplicate', pop()).click(); await pc.locator('.crumbs', { hasText: 'Tasks copy' }).waitFor(); await btn('Status of Walls').getByText('Done').waitFor(); await pc.locator('.grid input[value="From a button"]').waitFor()
  await pc.locator('.node', { hasText: 'Blocks' }).hover(); await pc.getByLabel('More for Blocks').click(); await btn('Save as template', pop()).click(); await pc.locator('.toast', { hasText: 'saved as a template' }).waitFor(); await btn('Templates').click()
  await btn('More for Blocks', pc.locator('dialog')).click(); const [d] = await Promise.all([pc.waitForEvent('download'), btn('Save as a file').click()]), f = await d.path(); await btn('More for Blocks', pc.locator('dialog')).click(); await btn('Share on this server').click(); await pc.locator('.toast', { hasText: 'Everyone' }).waitFor()
  await pc.locator('dialog input[type=file]').setInputFiles(f); await pc.locator('.toast', { hasText: 'Template added' }).waitFor(); assert.equal(await pc.locator('.tcard').count(), 2)
  await btn('Shared on this server').click(); await btn('Use Blocks').first().click(); await pc.locator('dialog').waitFor({ state: 'detached' }); await pc.locator('.bn-editor .column', { hasText: 'Left side' }).waitFor(); await pc.locator('iframe').waitFor()
})
await step('templates show what they look like, and can be looked around in', async () => {
  const names = () => pc.evaluate(async () => (await indexedDB.databases()).map(d => d.name).filter(n => n.includes('try')).length), nodes = () => pc.locator('.side .node').count(), had = await nodes(), url = pc.url(), dlg = pc.locator('dialog'), look = dlg.locator('.tlook')
  await btn('Templates').click(); await poll(() => pc.locator('.tshot .page').count(), 2); await pc.locator('.tshot .column').first().waitFor(); await btn('Popular').click(); const t = Date.now(); for (let i = 0; i < 100 && await pc.locator('.tshot .page').count() < 9; i++) await pc.waitForTimeout(100); assert.ok(await pc.locator('.tshot .page').count() > 8); assert.equal(await pc.locator('.tcard').count(), 14); console.log('     drawn in', Date.now() - t, 'ms'); await pc.waitForTimeout(300); await shot(pc, 'templates')
  await pc.locator('.tcard > .tpick', { hasText: 'Project tracker' }).click(); await look.locator('.board').waitFor(); await pc.waitForTimeout(400); await shot(pc, 'template-look'); await btn('All projects', look).waitFor(); await look.locator('.board').getByText('Make a plan').click(); await look.locator('h1', { hasText: 'Make a plan' }).waitFor(); await btn('Back to Project tracker', look).click(); await btn('Timeline', look).click(); await look.locator('.tl').first().waitFor()
  assert.equal(pc.url(), url); assert.equal(await nodes(), had); assert.equal(await names(), 0); await btn('All templates').click(); await btn('Yours').click(); await pc.locator('.tpick').first().click(); await look.locator('.column', { hasText: 'Left side' }).waitFor(); await btn('All templates').click(); await btn('Shared on this server').click(); await pc.locator('.tshot .page').first().waitFor()
  await btn('Popular').click(); await pc.locator('.tpick', { hasText: 'Reading list' }).click(); await look.locator('.board').waitFor(); await btn('Use this template').click(); await dlg.waitFor({ state: 'detached' }); await poll(() => pc.locator('.main .title').inputValue(), 'Reading list'); assert.equal(await nodes(), had + 1); await pc.keyboard.press('Escape'); await pc.locator('.node', { hasText: 'Reading list' }).hover(); await pc.getByLabel('More for Reading list', { exact: true }).click(); await btn('Move to trash', pop()).click(); await pc.locator('.node', { hasText: 'Reading list' }).waitFor({ state: 'detached' })
})
await step('hundreds of templates, on shelves and with a search', async () => {
  const dlg = pc.locator('dialog'), nav = dlg.locator('nav'), find = dlg.getByLabel('Find a template'), url = pc.url()
  await btn('Templates').click(); await btn('Travel', nav).click(); await dlg.locator('.tcard', { hasText: 'Packing list' }).locator('.tshot .page').waitFor(); assert.ok(await dlg.locator('.tcard').count() > 20); assert.equal(await nav.locator('[aria-pressed=true]').innerText().then(t => t.split('\n')[0]), 'Travel'); await shot(pc, 'shelves')
  assert.ok(await dlg.locator('.tshot .page').count() < 20, 'only draws what is in view'); await dlg.locator('.body').evaluate(b => b.scrollTo(0, b.scrollHeight)); await dlg.locator('.tcard').last().locator('.tshot .page').waitFor()
  await find.fill('race'); await dlg.locator('.tcard').first().getByText('Race plan', { exact: true }).waitFor(); await shot(pc, 'shelf-search'); await find.fill('e'); await poll(() => dlg.locator('.tcard').count(), 36); await dlg.locator('.more').scrollIntoViewIfNeeded(); await poll(async () => await dlg.locator('.tcard').count() > 36, true)
  await find.fill('zzzz'); await dlg.getByText('No template has “zzzz” in it').waitFor(); await btn('Work projects', nav).click(); assert.equal(await find.inputValue(), ''); await btn('Use Work breakdown', dlg).click(); await dlg.waitFor({ state: 'detached' }); await pc.locator('.embed .tl').first().waitFor(); await pc.locator('.embed .board').waitFor(); assert.notEqual(pc.url(), url)
  await pc.waitForTimeout(400); await pc.locator('.embed', { hasText: 'Hand over' }).first().waitFor(); await shot(pc, 'shelf-used'); await pc.locator('.node', { hasText: 'Work breakdown' }).first().hover(); await pc.getByLabel('More for Work breakdown', { exact: true }).click(); await btn('Move to trash', pop()).click()
})
for (const [name, look] of [['Project tracker', '.embed .board'], ['Household hub', '.embed .grid'], ['Recipe box', '.gallery .card'], ['Meeting notes', '.grid input[value="First meeting"]'], ['Budget', '.grid'], ['Reading list', '.board .card'], ['Trip planner', '.embed .grid'], ['Habit tracker', '.grid'], ['Meal planner', '.embed .board'], ['Goals', '.embed .meter'], ['Study hub', '.embed .gallery'], ['Job search', '.board .card'], ['Weekly planner', '.bn-editor h3'], ['Home inventory', '.grid']]) await step('ready-made: ' + name, async () => {
  await btn('Templates').click(); await btn('Popular').click(); if (name === 'Project tracker') await shot(pc, 'gallery'); await btn('Use ' + name).click(); await pc.locator('dialog').waitFor({ state: 'detached' }); await pc.locator(look).first().waitFor(); await pc.waitForTimeout(350); await shot(pc, 't-' + name.split(' ')[0])
  if (name === 'Habit tracker') { await pc.locator('.grid', { hasText: '75' }).waitFor(); if (new Date().getHours() >= 5) await pc.locator('.grid input[value="Today’s habits"]').waitFor({ timeout: 65000 }); await btn('Week by week').click(); await pc.waitForTimeout(300); await shot(pc, 'habits') }
  if (name === 'Budget') { await btn('Overview').click(); await pc.locator('.figure').first().waitFor(); await pc.waitForTimeout(200); await shot(pc, 'budget') }
  if (name === 'Recipe box') { await btn('New from a template').click(); await btn('New recipe', pop()).click(); await pc.locator('.bn-editor h2', { hasText: 'Ingredients' }).waitFor() }
})
await step('everything survives a reload, and the phone layout fits', async () => {
  await pc.waitForTimeout(1200); await pc.reload(); await pc.locator('.grid').waitFor(); const ph = await device({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await ph.goto(U); await ph.getByLabel('Username').fill('ann'); await ph.getByLabel('Password').fill('correct horse'); await btn('Sign in', ph).click(); await ph.locator('.title').waitFor(); await ph.getByText('Synced').first().waitFor({ state: 'attached' })
  for (const [n, sel, v] of [['Tasks', '.db', 'Dashboard'], ['Blocks', '.columns'], ['Tasks', '.db', 'Timeline']]) { await ph.locator('.bottom').getByText('Pages').click(); await ph.locator('.node', { hasText: n }).first().locator('a').click(); await ph.locator(sel).first().waitFor(); if (v) await btn(v, ph).first().click(); await ph.waitForTimeout(500); await shot(ph, 'ph-' + (v ?? n)); assert.ok(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n) }
})
fake.close(); await finish()
