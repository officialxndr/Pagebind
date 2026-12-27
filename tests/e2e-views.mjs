// How views are laid out: node tests/e2e-views.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(19011), { shot, step, finish } = K
const { pc, pop, btn, newPage, row, addProp, closePops, cell, addView, poll } = await helpers(K)
const day = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
const opt = async f => { await pc.getByTitle('View settings').click(); await btn(/Wrap|Lines|card|Card/.test(String(f)) ? /^Layout/ : /^Group/, pop()).click(); await f(pop()); await closePops() }, groups = () => pc.locator('.twist-row').evaluateAll(l => l.map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(', '))
const drag = async (a, b, dy = 0) => { const p = await a.boundingBox(), q = await b.boundingBox(); await pc.mouse.move(p.x + Math.min(30, p.width / 2), p.y + 10); await pc.mouse.down(); await pc.mouse.move(p.x + 50, p.y + 14, { steps: 3 }); await pc.mouse.move(q.x + q.width / 2, q.y + q.height - 12 + dy, { steps: 6 }); await pc.mouse.up() }

await step('group by date, number and several options', async () => {
  await newPage('Database', 'Trips'); for (const n of ['Rome', 'Oslo', 'Lima', 'Kyoto']) await row(n)
  for (const [n, d] of [['Rome', 0], ['Oslo', 1], ['Lima', 4]]) await cell(n, 3).locator('input').fill(day(d))
  await addProp('Multi-select', 'Tags'); await closePops(); await addProp('Number', 'Cost'); await closePops(); await addProp('Text', 'Notes'); await closePops()
  for (const [n, l] of [['Rome', ['Food', 'City']], ['Oslo', ['City']]]) { await btn(`Tags of ${n}`).click(); for (const t of l) { await pop().getByLabel('Find or add').fill(t); await pc.keyboard.press('Enter') } await closePops() }
  for (const [n, c] of [['Rome', 120], ['Oslo', 480], ['Lima', 130]]) { await cell(n, 5).locator('input').fill(String(c)); await pc.keyboard.press('Enter') }
  await opt(p => p.getByLabel('Group by').selectOption({ label: 'Due' })); await poll(groups, 'Today 1, Tomorrow 1, Next 7 days 1, Not set 1')
  await opt(async p => { await p.getByLabel('Dates by').selectOption('day'); await p.getByLabel('Latest first').check() }); await poll(async () => (await groups()).endsWith('Tomorrow 1, Today 1, Not set 1'), true); await shot(pc, 'v-group-date')
  await opt(async p => { await p.getByLabel('Latest first').uncheck(); await p.getByLabel('Group by').selectOption({ label: 'Cost' }); await p.getByLabel('Numbers in steps of').fill('100'); await pc.keyboard.press('Enter') }); await poll(groups, '100 to 200 2, 400 to 500 1, Not set 1')
  await opt(p => p.getByLabel('Group by').selectOption({ label: 'Tags' })); await poll(groups, 'Not set 2, Food 1, City 2')
  await drag(pc.locator('tr[data-row]', { has: pc.locator('input[value="Rome"]') }).first().locator('.row-grip'), pc.locator('tr[data-row]', { has: pc.locator('input[value="Oslo"]') }), -10); await poll(groups, 'Not set 2, City 2') // out of Food, still in City once
  await opt(p => p.getByLabel('Group by').selectOption({ label: 'No groups' }))
})
await step('rules in words above the rows', async () => {
  await pc.getByTitle('Filter', { exact: true }).click(); await btn('Add a filter', pop()).click(); await pop().getByLabel('Property').selectOption({ label: 'Cost' }); await pop().getByLabel('Condition').selectOption('more'); await pop().getByLabel('Value').fill('125'); await closePops()
  await btn('Property: Cost').click(); await btn('Sort descending', pop()).click(); await pc.locator('.rule', { hasText: 'Cost is more than 125' }).waitFor(); await shot(pc, 'v-rules')
  await pc.locator('.rule.set').click(); await pop().getByLabel('Value').fill('300'); await closePops(); await poll(() => pc.locator('tr[data-row]').count(), 1); await pc.locator('.rule.set').click(); await btn('Remove filter', pop()).click(); await poll(() => pc.locator('tr[data-row]').count(), 4)
  await btn('Change the order').click(); await btn('Clear sort', pop()).click(); await poll(() => pc.locator('.rules').count(), 0)
})
await step('wrapped text and column lines', async () => {
  await cell('Lima', 6).locator('input').fill('A long note about the food, the hills, the bus that did not come, and everything else worth telling'); await pc.keyboard.press('Enter')
  await opt(async p => { await p.getByLabel('Wrap long text').check(); await p.getByLabel('Lines between columns').check() })
  const note = pc.locator('textarea.cell[aria-label=Notes]').nth(2); assert.ok((await note.boundingBox()).height > 50, 'the note takes several lines'); await note.click(); await pc.keyboard.press('Control+End'); await pc.keyboard.press('Shift+Enter'); await pc.keyboard.type('The end'); await pc.keyboard.press('Enter'); await poll(async () => (await note.inputValue()).endsWith('telling\nThe end'), true); await shot(pc, 'v-wrap')
  await opt(p => p.getByLabel('Wrap long text').uncheck())
})
await step('board with rows of cards', async () => {
  await addView('Board'); for (const [n, s] of [['Rome', 'Done'], ['Oslo', 'In progress']]) await pc.locator('.card', { hasText: n }).click().then(() => btn(new RegExp(`^Status of ${n}`), pc.locator('.peek')).click()).then(() => btn(s, pop()).click())
  await pc.locator('.peek').getByLabel('Close', { exact: true }).click(); await opt(p => p.getByLabel('Split into rows by').selectOption({ label: 'Tags' })); await pc.locator('.lane').nth(1).waitFor(); await shot(pc, 'v-lanes')
  const lane = n => pc.locator('.lane', { hasText: n }), col = (l, i) => l.locator('section').nth(i); await drag(col(lane('City'), 2).locator('.card', { hasText: 'Oslo' }), col(lane('City'), 3)); await poll(() => col(lane('City'), 3).locator('.card').count(), 2)
  await drag(pc.locator('.lane').first().locator('.card', { hasText: 'Lima' }), col(lane('City'), 1)); await poll(() => lane('City').locator('.card', { hasText: 'Lima' }).count(), 1)
  await opt(p => p.getByLabel('Split into rows by').selectOption({ label: 'No rows' })); await opt(async p => { await p.getByLabel('On each card').selectOption('text'); await p.getByLabel('Card size').selectOption('l') })
  await pc.locator('.card', { hasText: 'Lima' }).click(); await pc.locator('.peek .bn-editor').click(); await pc.keyboard.type('Walk along the cliffs, then eat by the sea.'); await pc.locator('.card .words', { hasText: 'cliffs' }).waitFor(); await pc.locator('.peek').getByLabel('Close', { exact: true }).click(); await shot(pc, 'v-cards')
})
await step('a week of the calendar', async () => {
  await addView('Calendar'); await btn('Week').click(); await btn('Next week').waitFor(); await poll(() => pc.locator('.cal > div').count(), 7); await pc.locator('.event', { hasText: 'Rome' }).waitFor(); await btn('Next week').click(); await poll(() => pc.locator('.event', { hasText: 'Rome' }).count(), 0); await btn('Today').last().click(); await pc.locator('.event', { hasText: 'Rome' }).waitFor(); await shot(pc, 'v-week')
})
await step('properties kept out of the way, and a description', async () => {
  await pc.getByLabel('About this database').fill('Where to go, and what it costs.'); await pc.keyboard.press('Enter'); await btn('Table').click(); await btn('Property: Cost').click(); await pop().getByLabel('On an item’s page').selectOption('filled'); await closePops(); await btn('Property: Who').click(); await pop().getByLabel('On an item’s page').selectOption('never'); await closePops()
  await cell('Kyoto', 0).hover(); await btn('Open', cell('Kyoto', 0)).click(); await btn('2 more properties', pc.locator('.peek')).waitFor(); await shot(pc, 'v-props'); await btn('2 more properties', pc.locator('.peek')).click(); await btn('Property: Who', pc.locator('.peek')).waitFor(); await btn('Show less', pc.locator('.peek')).click()
  await pc.reload(); await poll(() => pc.getByLabel('About this database').inputValue(), 'Where to go, and what it costs.')
})
await step('cells from a spreadsheet, and arrow keys', async () => {
  await newPage('Database', 'Stock'); for (const n of ['Nails', 'Screws']) await row(n); await addProp('Number', 'Left'); await closePops(); const put = t => pc.evaluate(t => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, t), names = () => pc.locator('.grid tbody .name input').evaluateAll(l => l.map(x => x.value).join())
  await cell('Screws', 0).locator('input').focus(); await put('Bolts\tDone\t\t2026-03-04\t1,200\r\nHinges\tOn order\t\ttomorrow\tlots\r\n"Glue, ""strong"""\t\t\t\t7\r\n'); await poll(names, 'Nails,Bolts,Hinges,Glue, "strong"'); await poll(() => cell('Bolts', 4).locator('input').inputValue(), '1200'); await btn('Status of Hinges').getByText('On order').waitFor(); await pc.locator('.toast', { hasText: '3 rows pasted. 1 value did not fit' }).waitFor(); assert.equal(await cell('Hinges', 3).locator('input').inputValue(), day(1)); await shot(pc, 'v-paste')
  await pc.locator('.toast button').click(); await poll(names, 'Nails,Screws')
  await cell('Nails', 0).locator('input').focus(); await pc.keyboard.press('ArrowDown'); assert.equal(await pc.evaluate(() => document.activeElement.value), 'Screws'); await pc.keyboard.press('ArrowRight'); assert.equal(await pc.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Status of Screws'); await pc.keyboard.press('ArrowUp'); assert.equal(await pc.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Status of Nails')
  await pc.keyboard.press('Enter'); await pop().waitFor(); await closePops(); await cell('Nails', 4).locator('input').fill('30'); await pc.keyboard.press('Enter'); await cell('Nails', 0).hover(); await pc.getByRole('checkbox', { name: 'Select Nails' }).click(); await pc.evaluate(() => document.activeElement.blur())
  const got = await pc.evaluate(() => { const d = new DataTransfer(), e = new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return d.getData('text/plain') }); assert.equal(got, 'Nails\t\t\t\t30')
})
await step('totals of each group, a feed, and a locked database', async () => {
  await pc.locator('.tree .node', { hasText: 'Trips' }).locator('a').click(); await opt(p => p.getByLabel('Group by').selectOption({ label: 'Tags' })); await btn('Calculate Cost').click(); await btn('Sum', pop()).click(); await poll(() => pc.locator('tr.sums').last().innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Sum 730'); await shot(pc, 'v-sums')
  await addView('Feed'); await pc.locator('.entry', { hasText: 'Lima' }).getByText('Walk along the cliffs').waitFor(); assert.equal(await pc.locator('.entry [contenteditable=true]').count(), 0); await shot(pc, 'v-feed')
  await pc.getByTitle('Page options').first().click(); await btn('Lock views and properties', pop()).click(); await btn('Table').click(); await poll(() => pc.getByTitle('View settings').count(), 0); assert.equal(await pc.getByLabel('Add a view').count(), 0); assert.equal(await pc.locator('.grid th button').count(), 0); await pc.locator('.twist-row').first().click(); await poll(() => pc.locator('.twist-row').first().getAttribute('aria-expanded'), 'false')
  await cell('Oslo', 5).locator('input').fill('481'); await pc.keyboard.press('Enter'); await btn('Locked').click(); await pc.getByTitle('View settings').waitFor(); await poll(() => pc.locator('tr.sums').last().innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Sum 731')
})
await step('a board changed from its own headings', async () => {
  await newPage('Database', 'Tasks'); await row('Paint'); await btn('Board').first().click(); await btn('Change To do').click(); await pop().getByLabel('Name').fill('Later'); await pc.keyboard.press('Enter'); await btn('purple', pop()).click(); await closePops(); await pc.locator('.board section.h-purple', { hasText: 'Later' }).waitFor()
  await btn('Add a group').click(); await pop().getByLabel('New group').fill('Done and dusted'); await pc.keyboard.press('Enter'); await btn('Change Done and dusted').click(); await pop().getByLabel('Counts as').selectOption({ label: 'Done' }); await btn('Move right', pop()).click(); await btn('Move left', pop()).waitFor(); await shot(pc, 'v-col'); await btn('Delete', pop()).click(); await pc.locator('.toast', { hasText: 'deleted' }).waitFor(); await poll(() => btn('Change Done and dusted').count(), 0)
})
await step('a template for every new item, date filters, column shortcuts, a link to a view', async () => {
  await newPage('Database', 'Visits'); await btn('New from a template').click(); await btn('New template for this database', pop()).click(); await pc.locator('.notice', { hasText: 'editing a template' }).waitFor(); await pc.locator('.title').fill('Visit'); await pc.locator('.bn-editor').click(); await pc.keyboard.type('Bring a map'); await pc.waitForTimeout(900); await pc.locator('.crumbs a', { hasText: 'Visits' }).click(); await pc.locator('.grid').waitFor()
  await btn('New from a template').click(); await btn('Start every new item from Visit', pop()).click(); await closePops(); await btn('New').first().click(); await pc.locator('.peek .bn-editor').getByText('Bring a map').waitFor(); assert.equal(await pc.locator('.peek .title').inputValue(), 'Visit'); await pc.locator('.peek .title').fill('Lighthouse'); await pc.locator('.peek').getByLabel('Close', { exact: true }).click()
  await cell('Lighthouse', 3).locator('input').fill(day(0)); await btn('Property: Due').click(); await btn('Duplicate with its values', pop()).click(); await poll(() => cell('Lighthouse', 4).locator('input').inputValue(), day(0)); await btn('Property: Due copy').waitFor(); await btn('Property: Due').click(); await btn('Insert before', pop()).click(); await pop().getByLabel('Name', { exact: true }).fill('Why'); await pc.keyboard.press('Enter'); await closePops(); await poll(() => pc.locator('.grid th').evaluateAll(l => l.map(x => x.innerText.trim()).filter(Boolean).join()), 'Name,Status,Who,Why,Due,Due copy')
  await pc.getByTitle('Filter', { exact: true }).click(); await btn('Add a filter', pop()).click(); await pop().getByLabel('Property').selectOption({ label: 'Due' }); for (const op of ['week', 'month', 'last']) { await pop().getByLabel('Condition').selectOption(op); await poll(() => pc.locator('tr[data-row]').count(), 1) } await pop().getByLabel('Condition').selectOption('past'); await poll(() => pc.locator('tr[data-row]').count(), 0); await btn('Remove filter', pop()).click(); await closePops()
  const v = await pc.locator('.tabs [aria-pressed]', { hasText: 'Board' }).getAttribute('data-id'), url = pc.url(); await pc.locator('.tree .node', { hasText: 'Trips' }).locator('a').click(); await pc.goto(url + '//v-' + v); await pc.locator('.tabs [aria-pressed=true]', { hasText: 'Board' }).waitFor(); await pc.locator('.board').waitFor()
})
await step('what is typed in a panel is kept, however it is closed', async () => {
  const title = () => pc.locator('.main .title').first(), name = () => pc.locator('.db .tabs [aria-pressed=true]').innerText()
  await newPage('Database', 'Panels'); await row('A'); const go = async (v, shut) => { await pc.getByTitle('View settings').click(); await pop().getByLabel('View name').fill(v); await shut(); await poll(async () => (await name()).trim(), v) }
  await go('By outside', async () => { await pc.mouse.click(700, 700) }); await go('By item', async () => { await btn(/^Automations/, pop()).click(); await pc.locator('dialog').waitFor(); await pc.keyboard.press('Escape') }); await go('By its cross', async () => { await btn('Close', pop()).click() }); await go('By Escape', async () => { await pc.keyboard.press('Escape') }); await title().waitFor()
  const at = pc.url(); await pc.locator('.tree .node', { hasText: 'Trips' }).locator('a').click(); await pc.goto(at); await cell('A', 0).locator('input').fill('Half typed'); await pc.goBack(); await poll(() => pc.locator('.main .title').inputValue(), 'Trips'); await pc.goForward(); await pc.locator('.grid input[value="Half typed"]').waitFor(); await cell('Half typed', 0).locator('input').fill('Reloaded'); await pc.reload(); await pc.locator('.grid input[value="Reloaded"]').waitFor()
})
await finish()
