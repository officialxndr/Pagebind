// Views and columns: node tests/e2e-db.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(18996), { shot, step, finish } = K
const { pc, pop, btn, newPage, row, addProp, closePops, cell, addView, poll, val, says } = await helpers(K)
const col = n => pc.locator('.grid th', { hasText: n }), names = () => pc.locator('.grid tbody .name input').evaluateAll(l => l.map(x => x.value).join()), set = async (r, i, v) => { await cell(r, i).locator('input').first().fill(v); await pc.keyboard.press('Enter') }
const day = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }

await step('open beside, as a page, and back', async () => {
  await newPage('Database', 'Costs'); for (const n of ['Slab', 'Walls', 'Roof', 'Door']) await row(n)
  await cell('Walls', 0).hover(); await btn('Open', cell('Walls', 0)).click(); await pc.locator('.peek .props').waitFor(); assert.equal(await pc.locator('.main .grid').count(), 1); await pc.locator('.peek .bn-editor').click(); await pc.keyboard.type('Timber frame'); await shot(pc, 'peek')
  await cell('Roof', 0).hover(); await btn('Open', cell('Roof', 0)).click(); await poll(() => pc.locator('.peek .title').inputValue(), 'Roof'); await pc.goBack(); await poll(() => pc.locator('.peek .title').inputValue(), 'Walls')
  await btn('Open as a full page').click(); await pc.locator('.main .page.row').waitFor(); assert.equal(await pc.locator('.peek').count(), 0); await pc.goBack(); await pc.locator('.peek').getByLabel('Close', { exact: true }).click()
  await pc.getByTitle('View settings').click(); await btn(/^Layout/, pop()).click(); await pop().getByLabel('Open items').selectOption('page'); await closePops(); await cell('Walls', 0).hover(); await btn('Open', cell('Walls', 0)).click(); await pc.locator('.main .page.row').waitFor(); await pc.goBack(); await pc.locator('.grid').waitFor()
  await pc.getByTitle('View settings').click(); await btn(/^Layout/, pop()).click(); await pop().getByLabel('Open items').selectOption('centre'); await closePops(); await cell('Walls', 0).hover(); await btn('Open', cell('Walls', 0)).click(); await pc.locator('.peek.centre .props').waitFor(); await pc.waitForTimeout(200); await shot(pc, 'centre'); await btn('Close the item').click({ position: { x: 8, y: 300 } }); await poll(() => pc.locator('.peek').count(), 0)
  await pc.getByTitle('View settings').click(); await btn(/^Layout/, pop()).click(); await pop().getByLabel('Open items').selectOption('side'); await closePops()
})
await step('deleting an item closes its panel', async () => {
  await row('Junk'); await cell('Junk', 0).hover(); await btn('Open', cell('Junk', 0)).click(); await pc.locator('.peek').getByTitle('Page options').click(); await btn('Move to trash', pop()).click(); await poll(() => pc.locator('.peek').count(), 0); await poll(names, 'Slab,Walls,Roof,Door')
})
await step('number formats', async () => {
  await addProp('Number', 'Cost'); await pop().getByLabel('Show numbers as').selectOption('USD'); await closePops(); for (const [r, v] of [['Slab', '1200'], ['Walls', '300.5'], ['Roof', '2500']]) await set(r, 4, v)
  await val('Slab', 4, '$1,200'); await val('Walls', 4, '$300.50'); await cell('Slab', 4).locator('input').focus(); await val('Slab', 4, '1200'); await pc.keyboard.press('Tab')
  await addProp('Number', 'Progress'); await pop().getByLabel('Show numbers as').selectOption('bar'); await closePops(); await set('Slab', 5, '80'); await cell('Slab', 5).locator('.meter').waitFor()
  await addProp('Number', 'Rating'); await pop().getByLabel('Show numbers as').selectOption('stars'); await closePops(); await btn('4 of 5', cell('Roof', 6)).click(); await poll(() => cell('Roof', 6).locator('.full').count(), 4)
})
await step('totals under the table', async () => {
  await btn('Calculate Cost').click(); await btn('Sum', pop()).click(); await btn('Calculate Cost').getByText('$4,000.50').waitFor(); await btn('Calculate Name').click(); await btn('Count all', pop()).click(); await btn('Calculate Name').getByText('4').waitFor()
  await btn('Calculate Status').click(); await btn('Percent done', pop()).click(); await btn('Status of Slab').click(); await btn('Done', pop()).click(); await btn('Calculate Status').getByText('25%').waitFor(); await shot(pc, 'totals')
})
await step('column widths', async () => {
  const w = async n => Math.round((await col(n).boundingBox()).width), before = await w('Who'), b = await col('Status').boundingBox()
  await pc.mouse.move(b.x + b.width, b.y + 12); await pc.mouse.down(); await pc.mouse.move(b.x + b.width - 60, b.y + 12, { steps: 4 }); await pc.mouse.up(); await pc.waitForTimeout(80)
  assert.ok(Math.abs(await w('Status') - (b.width - 60)) < 3, `status ${await w('Status')} of ${b.width}`); assert.ok(Math.abs(await w('Who') - before) < 3); await pc.reload(); await pc.locator('.grid').waitFor(); assert.ok(Math.abs(await w('Status') - (b.width - 60)) < 3)
})
await step('column menu: sort, then sort, hide, filter', async () => {
  await btn('Property: Cost').click(); await btn('Sort descending', pop()).click(); await poll(names, 'Roof,Slab,Walls,Door')
  await btn(/^Sort$/).click(); await btn('Then sort by', pop()).click(); await btn('Name', pop()).click(); await pop().getByLabel('Order').first().selectOption('asc'); await closePops(); await poll(names, 'Walls,Slab,Roof,Door'); await pc.getByTitle('Sort', { exact: true }).click(); await btn('Clear sort', pop()).click(); await poll(names, 'Slab,Walls,Roof,Door')
  await btn('Property: Progress').click(); await btn('Hide in this view', pop()).click(); await poll(() => col('Progress').count(), 0); await pc.locator('.toast button').click(); await col('Progress').waitFor()
  await btn('Property: Cost').click(); await btn('Filter by this', pop()).click(); await pop().getByLabel('Condition').selectOption('more'); await pop().getByLabel('Value').fill('1000'); await poll(names, 'Slab,Roof')
  await btn('Add a filter', pop()).click(); await pop().getByLabel('Property').last().selectOption('title'); await pop().getByLabel('Value').last().fill('Door'); await poll(names, ''); await pop().getByLabel('Match').selectOption('any'); await poll(names, 'Slab,Roof,Door'); await shot(pc, 'filters'); for (let i = 0; i < 2; i++) await pop().getByLabel('Remove filter').first().click(); await closePops(); await poll(names, 'Slab,Walls,Roof,Door')
})
await step('search in a view, and colour rules', async () => {
  await btn('Search in this view').click(); await pc.keyboard.type('roo'); await poll(names, 'Roof'); await pc.keyboard.press('Escape'); await poll(names, 'Slab,Walls,Roof,Door')
  await pc.getByTitle('View settings').click(); await btn(/^Conditional/, pop()).click(); await btn('Add a colour rule', pop()).click(); await pop().getByLabel('Value').selectOption({ label: 'Done' }); await closePops(); await poll(() => pc.locator('.grid tr.hue').count(), 1); await shot(pc, 'hues')
})
await step('dates with a time', async () => {
  await btn('Property: Due').click(); await pop().getByLabel('Include a time').check(); await closePops(); await cell('Slab', 3).locator('input').first().fill(day(0)); await pc.getByLabel('Time of Due').first().fill('14:30')
  await addView('Calendar'); await pc.locator('.event time').waitFor(); assert.match(await pc.locator('.event').innerText(), /2:30/); const e = await pc.locator('.event').boundingBox(), t = pc.locator(`[data-day="${day(day(0).endsWith('01') ? 1 : -1)}"]`), b = await t.boundingBox()
  await pc.mouse.move(e.x + 10, e.y + 8); await pc.mouse.down(); await pc.mouse.move(b.x + 20, b.y + 50, { steps: 5 }); await pc.mouse.up(); await t.locator('.event time').waitFor(); await shot(pc, 'calendar-time')
  await btn('Table', pc.locator('.tabs')).click(); assert.equal(await pc.getByLabel('Time of Due').first().inputValue(), '14:30')
})
await step('a long table is drawn in parts', async () => {
  await pc.getByLabel('Files to import').setInputFiles({ name: 'Long.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Cost\n' + Array.from({ length: 900 }, (_, i) => `Item ${i},${i}`).join('\n')) }); await cell('Item 5', 0).waitFor(); const drawn = () => pc.locator('.grid tbody tr[data-row]').count(); assert.ok(await drawn() < 300, `${await drawn()} rows`); await pc.getByText('900 rows', { exact: true }).waitFor()
  await btn('Calculate Cost').click(); await btn('Sum', pop()).click(); await btn('Calculate Cost').getByText('404,550').or(btn('Calculate Cost').getByText('404550')).waitFor(); await row('Brand new'); await cell('Brand new', 0).waitFor()
  for (let i = 0; i < 40 && await pc.locator('.more').count(); i++) { await pc.locator('.main').evaluate(m => m.scrollTo(0, m.scrollHeight)); await pc.waitForTimeout(60) } await poll(drawn, 901)
})
void says
await finish()
