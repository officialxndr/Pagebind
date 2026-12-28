// Databases: node tests/e2e-data.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(18991), { shot, step, finish } = K
const { pc, pop, btn, slash, newPage, row, addProp, closePops, cell, setDate, dateIs, addView, poll, val, says } = await helpers(K)
void [slash, row, addProp, cell, addView, poll, val, says]

await step('add properties, change a type and undo it', async () => {
  await newPage('Database', 'Tasks'); for (const n of ['Slab', 'Walls', 'Roof']) await row(n)
  await addProp('Text', 'Cost'); await closePops()
  for (const [r, v] of [['Slab', '$1,200'], ['Walls', '300'], ['Roof', 'a lot']]) { await cell(r, 4).locator('input').fill(v); await pc.keyboard.press('Enter') }
  const type = async t => { await btn('Property: Cost').click(); await btn(/^Type/, pop()).click(); await btn(t, pop().locator('.types')).click(); await closePops() }
  await type('Number'); await pc.locator('.toast', { hasText: '1 value does not fit' }).waitFor(); await val('Slab', 4, '1200'); await val('Roof', 4, '')
  await pc.locator('.toast button').click(); await val('Roof', 4, 'a lot'); await val('Slab', 4, '$1,200')
  await type('Select'); await cell('Roof', 4).locator('.chip', { hasText: 'a lot' }).waitFor(); await type('Number'); await val('Walls', 4, '300')
})
await step('formula, with a mistake explained', async () => {
  await addProp('Formula', 'With tax'); await pop().getByLabel('Formula').fill('prop("Cost") * '); await pop().getByText('stops too early').waitFor(); await pop().getByLabel('Formula').fill('if(empty(prop("Cost")), "none", prop("Cost") * 1.2)'); await pop().getByText('Slab:').waitFor(); await shot(pc, 'formula'); await closePops()
  await says('Slab', 5, (1440).toLocaleString()); await says('Roof', 5, 'none')
  await btn('Property: Cost').click(); await pop().getByLabel('Name', { exact: true }).fill('Price'); await pc.keyboard.press('Enter'); await closePops(); await says('Walls', 5, '360')
})
await step('relation works from both sides, and a rollup adds up', async () => {
  await newPage('Database', 'Projects'); await row('Studio'); await pc.locator('.node', { hasText: 'Tasks' }).locator('a').click(); await pc.locator('.grid input[value="Slab"]').waitFor()
  await addProp('Relation', 'Project'); await pop().getByLabel('Points to').selectOption({ label: 'Projects' }); await closePops()
  for (const r of ['Slab', 'Walls']) { await btn(`Project of ${r}`).click(); await btn('Studio', pop()).click(); await closePops() }
  await btn('Status of Slab').click(); await btn('Done', pop()).click(); await shot(pc, 'relation')
  await pc.locator('.node', { hasText: 'Projects' }).locator('a').click(); await btn('Tasks of Studio').locator('.rel', { hasText: 'Walls' }).waitFor()
  await btn('Tasks of Studio').click(); await btn('Roof', pop()).click(); await btn('Slab', pop()).click(); await closePops() // add one, take one away, from the far side
  await addProp('Rollup', 'Total'); await pop().getByLabel('Look through').selectOption({ label: 'Tasks' }); await pop().getByLabel('Work out').selectOption('sum'); await pop().getByLabel(/^Of/).selectOption({ label: 'Price' }); await closePops()
  await says('Studio', 5, '300')
  await pc.locator('.node', { hasText: 'Tasks' }).locator('a').click(); await btn('Project of Roof').locator('.rel').waitFor(); assert.equal(await btn('Project of Slab').locator('.rel').count(), 0)
})
await step('sub-items and grouping', async () => {
  await cell('Walls', 0).hover(); await btn('Add a sub-item to Walls').click(); await pc.waitForTimeout(100); await pc.keyboard.type('Studs'); await pc.keyboard.press('Enter'); const pad = await cell('Studs', 0).locator('.name-cell').evaluate(e => e.style.paddingLeft); assert.equal(pad, '22px')
  await cell('Studs', 0).hover(); await shot(pc, 'sub-row'); await btn('Move Studs to trash').click(); await poll(() => pc.locator('.grid input[value="Studs"]').count(), 0); await pc.locator('.toast button').click(); await cell('Studs', 0).waitFor()
  await cell('Walls', 0).hover(); await btn('Open', cell('Walls', 0)).click(); const part = pc.locator('.subs .part-of', { hasText: 'Studs' }); await part.hover(); await shot(pc, 'sub-page'); await part.getByLabel('More for Studs').click(); await btn('Take out of Walls', pop()).click(); await poll(() => part.count(), 0); await pc.locator('.toast button').click(); await part.hover(); await btn('Move Studs to trash', part).click(); await poll(() => part.count(), 0); await pc.locator('.toast button').click(); await part.waitFor(); await pc.locator('.peek').getByLabel('Close', { exact: true }).click()
  await btn('Hide sub-items of Walls').click(); assert.equal(await pc.locator('.grid input[value="Studs"]').count(), 0); await btn('Show sub-items of Walls').click()
  await pc.getByTitle('View settings').click(); await btn(/^Group/, pop()).click(); await pop().getByLabel('Group by').selectOption({ label: 'Status' }); await closePops(); await pc.locator('.grid tr.group', { hasText: 'Done' }).waitFor(); await shot(pc, 'table-grouped')
})
await step('timeline: drag, and what waits moves along', async () => {
  await addView('Timeline'); await pc.getByTitle('View settings').click(); await btn(/^Layout/, pop()).click(); await btn('Turn on dependencies', pop()).click(); await closePops()
  await btn('Table').click(); const d = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
  await setDate(cell('Slab', 3), d(0)); await setDate(cell('Walls', 3), d(1)); await btn('Waits for of Walls').click(); await btn('Slab', pop()).click(); await closePops()
  await btn('Timeline').click(); const bar = pc.locator('.tl-bar button[aria-label^="Slab"]'), a = await bar.boundingBox(); await shot(pc, 'timeline')
  await pc.mouse.move(a.x + 12, a.y + 12); await pc.mouse.down(); await pc.mouse.move(a.x + 12 + 38 * 3, a.y + 12, { steps: 5 }); await pc.mouse.up()
  await btn('Table').click(); await dateIs('Slab', 3, d(3)); await dateIs('Walls', 3, d(4))
})
await step('dates that run to another date', async () => {
  const d = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }, bar = () => pc.locator('.tl-bar').filter({ has: pc.locator('button[aria-label^="Slab"]') })
  await btn('Timeline').click(); const one = await bar().boundingBox(), g = await bar().locator('.grip.r').boundingBox(); await pc.mouse.move(g.x + 3, g.y + 8); await pc.mouse.down(); await pc.mouse.move(g.x + 3 + 38 * 2, g.y + 8, { steps: 5 }); await pc.mouse.up(); await poll(async () => Math.round(((await bar().boundingBox()).width - one.width) / 38), 2)
  await btn('Table').click(); const c = cell('Slab', 3).locator('button.cell'); assert.match(await c.innerText(), /→/); await c.click(); const us = n => d(n).replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1'); await poll(() => pop().getByLabel('End', { exact: true }).inputValue(), us(5)); await shot(pc, 'date-range'); await pop().getByLabel('Start', { exact: true }).fill(d(4)); await pop().getByLabel('End', { exact: true }).fill(us(6)); await pc.keyboard.press('Enter'); await poll(() => pc.locator('.pop').count(), 0); await c.click(); await poll(() => pop().getByLabel('Start', { exact: true }).inputValue(), us(4)); await poll(() => pop().getByLabel('End', { exact: true }).inputValue(), us(6)); await closePops()
  await addView('Calendar'); await btn('Next month').waitFor(); const seen = async () => { let n = await pc.locator('.event', { hasText: 'Slab' }).count(); if (n < 3) { await btn('Next month').click(); n = Math.max(n, await pc.locator('.event', { hasText: 'Slab' }).count()); await btn('Previous month').click() } return n }; await poll(seen, 3); await shot(pc, 'calendar-range')
  await btn('Table').click(); await c.click(); await pop().getByLabel('End date').uncheck(); await closePops(); await dateIs('Slab', 3, d(4)); await setDate(cell('Slab', 3), d(3))
})
await step('chart, numbers, dashboard', async () => {
  await addView('Chart'); await pc.locator('.bars > div', { hasText: 'Done' }).waitFor(); await btn('Show numbers').click(); await pc.locator('.numbers td', { hasText: 'Done' }).waitFor(); await btn('Show chart').click()
  await pc.getByTitle('View settings').click(); await btn(/^Layout/, pop()).click(); await pop().getByLabel('Kind').selectOption('share'); await closePops(); await pc.locator('.share-bar').waitFor(); await shot(pc, 'chart-share')
  await pc.getByTitle('View settings').click(); await btn(/^Layout/, pop()).click(); await pop().getByLabel('For each').selectOption({ label: 'Due' }); await pop().getByLabel('Dates by').selectOption('day'); await pop().getByLabel('Kind').selectOption('line'); await closePops(); await pc.locator('.plot svg').hover(); await pc.locator('.tip-box').waitFor(); await shot(pc, 'chart-line')
  await addView('Dashboard'); await pc.locator('.figure', { hasText: '25%' }).waitFor(); await btn('Add a widget').click(); await btn('Another view', pop()).click(); await pc.locator('.widget.view .grid').waitFor(); await shot(pc, 'dashboard')
})
await step('form checks, then adds a row', async () => {
  await addView('Form'); await btn('Submit').click(); await pc.getByText('Please fill this in').waitFor(); await pc.locator('.form-view > .field input').first().fill('Paint'); await btn('Who').click(); await btn('Ann', pop()).click(); await shot(pc, 'form'); await btn('Submit').click(); await pc.locator('.toast', { hasText: 'Added to Tasks' }).waitFor()
  await btn('Table').click(); await btn('Who of Paint').getByText('Ann').waitFor()
})
await step('map: find an address', async () => {
  await addView('Map'); await btn('Table').click(); await btn('Place of Slab').click(); await pop().getByLabel('Place', { exact: true }).fill('lake house'); await btn('Find on the map', pop()).click(); await btn(/Lake House/, pop()).click(); await btn('Map').click(); await pc.locator('.pin').waitFor(); await pc.waitForTimeout(400); await shot(pc, 'map')
})
await step('button and automations', async () => {
  await btn('Table').click(); await addProp('Button', 'Finish'); await btn('Add a step', pop()).click(); await pop().getByLabel(/^Property/).selectOption({ label: 'Status' }); await btn('Status', pop()).click(); await btn('Done', pop()).click(); await closePops()
  await pc.getByTitle('View settings').click(); await btn(/^Automations/, pop()).click(); await btn('New automation').click(); const d = pc.locator('dialog'); await d.locator('.auto').getByLabel(/^Property/).first().selectOption({ label: 'Status' }); await d.getByLabel('Becomes').selectOption({ label: 'Done' })
  await btn('Add a step', d).click(); await d.locator('.action').getByLabel(/^Property/).selectOption({ label: 'Due' }); await d.getByLabel('How to fill Due').selectOption({ label: 'Tomorrow' }); await shot(pc, 'automation'); await btn('Close', d).click()
  await cell('Roof', 10).getByRole('button', { name: 'Finish' }).click().catch(async () => pc.locator('.grid tbody tr', { has: pc.locator('input[value="Roof"]') }).getByRole('button', { name: 'Finish' }).click())
  await btn('Status of Roof').getByText('Done').waitFor(); await pc.waitForTimeout(100); const t = new Date(); t.setDate(t.getDate() + 1); await dateIs('Roof', 3, `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`)
})
await step('sprints: plan, then finish and carry over', async () => {
  await pc.getByTitle('View settings').click(); await btn(/^Turn into/, pop()).click(); await btn(/^Tasks in sprints/, pop()).click(); await btn('Sprint of Walls').click(); await btn('Sprint 1', pop()).click(); await btn('Sprint of Slab').click(); await btn('Sprint 1', pop()).click()
  await btn('Current sprint').click(); await pc.locator('.board .card', { hasText: /^Walls/ }).waitFor(); assert.equal(await pc.locator('.board .card').count(), 2); await pc.locator('.sprint', { hasText: '1 of 2 done' }).waitFor(); await shot(pc, 'sprint')
  await btn('Finish sprint').click(); await btn('Move to Sprint 2').click(); await pc.locator('.sprint', { hasText: 'Sprint 2' }).waitFor(); assert.equal(await pc.locator('.board .card').count(), 1)
})
await step('a daily automation runs once, even with two devices open', async () => {
  await newPage('Database', 'Chores'); await row('Example'); await pc.getByTitle('View settings').click(); await btn(/^Automations/, pop()).click(); await btn('New automation').click(); const d = pc.locator('dialog')
  await d.getByLabel(/^When/).selectOption('day'); await btn('Add a step', d).click(); await d.getByLabel(/^To/).selectOption({ label: 'Chores' }); await d.getByLabel('Name of the new row').fill('Water the plants'); await pc.keyboard.press('Enter'); await btn('Close', d).click(); await pc.waitForTimeout(500)
  const two = await K.device({ viewport: { width: 1200, height: 800 } }) // both wake up tomorrow
  const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(12, 0, 0, 0)
  await two.goto(K.U); await two.getByLabel('Username').fill('ann'); await two.getByLabel('Password').fill('correct horse'); await btn('Sign in', two).click(); await two.locator('.title').waitFor()
  for (const p of [pc, two]) await p.clock.setSystemTime(at)
  await two.goto(pc.url()); await Promise.all([pc.reload(), two.reload()]); for (const p of [pc, two]) await p.locator('.grid input[value="Water the plants"]').waitFor({ timeout: 12000 })
  await pc.waitForTimeout(1500); for (const p of [pc, two]) assert.equal(await p.locator('.grid input[value="Water the plants"]').count(), 1)
})
await finish()
