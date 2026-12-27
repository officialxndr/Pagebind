// Picking, dragging and right-clicking, in the editor and in databases.
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const k = await kit(18934), h = await helpers(k), { pc, pop, btn, slash, newPage, row, poll } = h, { step, shot, finish } = k
const names = () => pc.locator('.grid tbody tr[data-row] .name input').evaluateAll(l => l.map(i => i.value).join()), text = () => pc.locator('.bn-editor').first().evaluate(e => [...e.querySelectorAll('.bn-inline-content')].map(x => x.textContent).filter(Boolean).join())
const drag = async (x, y, x2, y2, before) => { await pc.mouse.move(x, y); await pc.mouse.down(); await pc.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 4 }); await pc.mouse.move(x2, y2, { steps: 5 }); await pc.waitForTimeout(60); await before?.(); await pc.mouse.up(); await pc.waitForTimeout(120) }
const mid = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b] }
const line = n => pc.locator('.grid tr[data-row]', { has: pc.locator(`input[value="${n}"]`) }), sel = () => pc.locator('.grid tr.sel').count()
const right = l => l.click({ button: 'right' })

await newPage('Database', 'Jobs')
await step('drag rows by the handle', async () => {
  for (const n of ['A', 'B', 'C', 'D', 'E']) await row(n)
  await line('D').hover(); const [x, y] = await mid(line('D').locator('.row-grip')), [, , a] = await mid(line('A'))
  await drag(x, y, x + 30, a.y + 5, () => shot(pc, 'row-drag')); await poll(names, 'D,A,B,C,E')
  await line('D').hover(); const [x1, y1] = await mid(line('D').locator('.row-grip')), [, , c] = await mid(line('C')); await drag(x1, y1, x1, c.y + c.height - 4); await poll(names, 'A,B,C,D,E')
})
await step('drag a box over rows, then move them together', async () => {
  const [x, , b] = await mid(line('B')), [, , c] = await mid(line('C'))
  await drag(x, b.y + 12, x + 60, c.y + 20, () => shot(pc, 'row-box')); await poll(sel, 2); await pc.getByText('2 selected').waitFor(); assert.equal(await pc.locator('.ProseMirror-selectednode').count(), 0)
  await line('C').hover(); const [gx, gy] = await mid(line('C').locator('.row-grip')), [, , e] = await mid(line('E')); await drag(gx, gy, gx, e.y + e.height - 4); await poll(names, 'A,D,E,B,C')
  await btn('Edit', pc.locator('.picked-bar')).count(); await pc.locator('.picked-bar button').first().click(); await pc.getByLabel('Status of all selected').click(); await btn('Done', pop()).click(); await h.closePops()
  await poll(async () => await pc.locator('.grid tr.sel', { hasText: 'Done' }).count(), 2); await pc.keyboard.press('Escape'); await poll(sel, 0)
  const [ax, ay, top] = await mid(line('A')); await drag(top.x + top.width + 25, ay, ax, ay + 45); await poll(sel, 2); await pc.locator('.title').click(); // from the margin
  await pc.mouse.click(top.x + top.width + 25, ay + 400); await poll(sel, 0)
})
await step('tick boxes, duplicate, delete, undo', async () => {
  await line('A').hover(); await line('A').getByRole('checkbox', { name: 'Select A' }).click(); await line('E').hover(); await line('E').getByRole('checkbox', { name: 'Select E' }).click({ modifiers: ['Shift'] }); await poll(sel, 3); await shot(pc, 'ticks')
  await pc.keyboard.press('Delete'); await poll(names, 'B,C'); await btn('Undo').click(); await poll(names, 'A,D,E,B,C')
  await right(line('D').locator('.name input')); await shot(pc, 'row-menu'); await btn('Duplicate', pop()).click(); await poll(names, 'A,D,D copy,E,B,C')
  await right(line('D copy').locator('.name input')); await btn('Move to trash', pop()).click(); await poll(names, 'A,D,E,B,C')
})
await step('drag a column', async () => { const heads = () => pc.locator('.grid th[data-id]').allInnerTexts().then(l => l.join()); const [x, y] = await mid(pc.locator('.grid th', { hasText: 'Due' })), [, , s] = await mid(pc.locator('.grid th', { hasText: 'Status' })); await drag(x, y, s.x + 8, y); await poll(heads, 'Due,Status,Who') })
await step('sorted views say why a row does not move', async () => {
  await btn('Sort').click(); await btn('Name', pop()).click(); await h.closePops(); await poll(names, 'A,B,C,D,E'); await line('E').hover(); const [x, y] = await mid(line('E').locator('.row-grip')), [, , a] = await mid(line('A')); await drag(x, y, x, a.y + 4)
  await btn('Clear the sort').click(); await poll(names, 'A,D,E,B,C')
})
const tabs = () => pc.locator('.db .tabs [data-id]').allInnerTexts().then(l => l.join()), tab = n => btn(n, pc.locator('.db .tabs')), open = async n => { if (await tab(n).getAttribute('aria-pressed') !== 'true') await tab(n).click() }
await step('right-click a view', async () => {
  await right(tab('Board')); await shot(pc, 'view-menu'); await btn('Rename', pop()).click(); await pop().getByLabel('View name').fill('By status'); await pc.keyboard.press('Enter'); await poll(tabs, 'Table,By status')
  await h.closePops(); await right(tab('By status')); await btn('Duplicate view', pop()).click(); await poll(tabs, 'Table,By status,By status copy'); await pc.locator('.board').waitFor()
  await right(tab('By status copy')); await btn(/^Display as/, pop()).click(); await btn('List', pop()).click(); await pc.locator('.list .line').first().waitFor()
  await right(tab('By status copy')); await btn('Move left', pop()).click(); await poll(tabs, 'Table,By status copy,By status'); await btn('Edit view', pop()).click(); await btn(/^Property visibility/, pop()).click(); await btn('Hide Who', pop()).click(); await btn('Show Who', pop()).waitFor(); await btn('Show all', pop()).click(); await shot(pc, 'view-edit'); await h.closePops()
  const [x, y] = await mid(tab('By status')), [, , t] = await mid(tab('Table')); await drag(x, y, t.x + 5, y); await poll(tabs, 'By status,Table,By status copy')
  await right(tab('By status copy')); await btn('Delete view', pop()).click(); await poll(tabs, 'By status,Table'); await btn('Undo').click(); await poll(tabs, 'By status,Table,By status copy')
})
await step('list and board order', async () => {
  await open('By status copy'); const l = pc.locator('.line-box'), order = () => l.locator('b').allInnerTexts().then(x => x.join()); await poll(order, 'A,D,E,B,C'); await l.nth(2).hover(); const [x, y] = await mid(l.nth(2).locator('.row-grip')), [, , a] = await mid(l.first()); await drag(x, y, x, a.y + 4); await poll(order, 'E,A,D,B,C'); await shot(pc, 'list')
  await open('By status'); const done = pc.locator('.board section', { hasText: 'Done' }), cards = () => done.locator('.card b').allInnerTexts().then(x => x.join()); await poll(cards, 'B,C')
  const [bx, by] = await mid(done.locator('.card').last()), [, , c] = await mid(done.locator('.card').first()); await drag(bx, by, bx, c.y + 4, () => shot(pc, 'card-drag')); await poll(cards, 'C,B')
  await right(done.locator('.card').first()); await btn('Open', pop()).click(); await pc.locator('.props').waitFor()
})
await step('add a property from an item’s own page', async () => {
  await shot(pc, 'item'); await btn('Add a property', pc.locator('.props')).click(); await btn('Number', pop().locator('.types')).click(); await pop().getByLabel('Name', { exact: true }).fill('Cost'); await pc.keyboard.press('Enter'); await btn('Done', pop()).click()
  const c = pc.locator('.props input[aria-label="Cost"]'); await c.fill('12'); await c.press('Enter'); await right(pc.locator('.props .prop-head', { hasText: 'Cost' })); await btn(/^Type/, pop()).waitFor(); await h.closePops()
})
await newPage('Page', 'Notes')
const block = n => pc.locator('.bn-editor .bn-inline-content', { hasText: new RegExp(`^${n}$`) }), picked = () => pc.locator('.bn-editor .picked').count()
await step('drag a box over blocks', async () => {
  await pc.locator('.bn-editor').click(); for (const t of ['one', 'two', 'three', 'four', 'five']) { await pc.keyboard.type(t); await pc.keyboard.press('Enter') }
  const [, , a] = await mid(block('two')), [, , b] = await mid(block('three')); await drag(a.x - 70, a.y + 4, a.x + 60, b.y + 10, () => shot(pc, 'block-box')); await poll(picked, 2); await pc.getByText('2 selected').waitFor()
  await pc.keyboard.type('x'); assert.equal(await text(), 'one,two,three,four,five')
  await block('two').hover(); const g = pc.locator('.bn-side-menu [draggable=true]').first(); await g.waitFor(); await pc.waitForTimeout(200); const [gx, gy] = await mid(g), [, , f] = await mid(block('five')); await drag(gx, gy, f.x + 20, f.y + f.height - 1); await poll(text, 'one,four,five,two,three'); await shot(pc, 'block-moved')
})
await step('duplicate, delete and undo blocks', async () => {
  const [, , a] = await mid(block('one')), [, , b] = await mid(block('four')), box = () => drag(1250, a.y - 4, a.x + 10, b.y + 8); await box(); await poll(picked, 2)
  await pc.keyboard.press('Control+d'); await poll(text, 'one,four,one,four,five,two,three'); await box(); await poll(picked, 2); await pc.keyboard.press('Delete'); await poll(text, 'one,four,five,two,three'); await poll(picked, 0)
  await pc.keyboard.press('Control+z'); await poll(text, 'one,four,one,four,five,two,three'); await box(); await poll(picked, 2); await pc.locator('.picked-bar').getByText('Delete').click(); await poll(text, 'one,four,five,two,three')
  await box(); await poll(picked, 2); await pc.keyboard.press('Escape'); await poll(picked, 0); await block('one').dblclick(); assert.equal(await pc.evaluate(() => getSelection().toString().trim()), 'one')
})
await step('a database in a page is not highlighted, and moves by its handle', async () => {
  await block('three').click(); await pc.keyboard.press('End'); await pc.keyboard.press('Enter'); await slash('database', 'Database'); const e = pc.locator('.embed'); await e.waitFor(); await pc.waitForTimeout(400)
  const none = async () => { await pc.waitForTimeout(150); assert.equal(await pc.locator('.ProseMirror-selectednode,.picked').count(), 0) }
  await e.locator('.count').click(); await none(); await btn('Board', e.locator('.tabs')).click(); await none(); await e.locator('.board header').first().click(); await none(); await btn('Table', e.locator('.tabs')).click()
  for (const n of ['p', 'q']) { await e.locator('.add-row').click(); await pc.waitForTimeout(90); await pc.keyboard.type(n); await pc.keyboard.press('Enter') }
  const [x, , p] = await mid(line('p')), [, , q] = await mid(line('q')); await drag(x, p.y + 10, x + 20, q.y + 20); await poll(sel, 2); await poll(picked, 0); await shot(pc, 'embed-rows'); await pc.keyboard.press('Escape'); await poll(sel, 0)
  await e.locator('.scroll').evaluate(x => { x.scrollLeft = 60 }); await line('q').locator('.name').hover(); await shot(pc, 'embed-scrolled')
  const [hx, hy] = await mid(line('q').locator('.row-grip')); await drag(hx, hy, hx, p.y + 4); await poll(names, 'q,p')
  await e.locator('.embed-title').hover(); await pc.waitForTimeout(250); const [gx, gy] = await mid(pc.locator('.bn-side-menu [draggable=true]').first()), [, , o] = await mid(block('one')); await drag(gx, gy, o.x + 10, o.y + 2)
  await poll(() => pc.evaluate(() => { const l = [...document.querySelectorAll('.bn-editor .bn-block-content')]; return l[0].dataset.contentType }), 'database')
})
await step('a quick flick of the handle still drags', async () => {
  const kinds = () => pc.evaluate(() => [...document.querySelectorAll('.bn-editor .bn-block-content')].findIndex(x => x.dataset.contentType === 'database'))
  await pc.locator('.embed-title').hover(); await pc.waitForTimeout(250); const [gx, gy] = await mid(pc.locator('.bn-side-menu [draggable=true]').first()), [, , f] = await mid(block('three'))
  await pc.mouse.move(gx, gy); await pc.mouse.down(); await pc.mouse.move(gx + 60, gy + 90); await pc.mouse.move(f.x + 20, f.y + f.height - 1, { steps: 2 }); await pc.waitForTimeout(80); await pc.mouse.up(); await poll(kinds, 5)
})
await step('the handle is level with the first line of every kind of block', async () => {
  await newPage('Page', 'Level'); await pc.locator('.bn-editor').click()
  for (const [mark, t] of [['# ', 'Big'], ['## ', 'Middle'], ['### ', 'Small'], ['', 'Plain'], ['- ', 'Bullet'], ['> ', 'Quote']]) { await pc.keyboard.type(mark + t); await pc.keyboard.press('Enter'); await pc.keyboard.press('Enter') }
  await slash('callout', /Callout/); await pc.keyboard.type('Called'); await pc.keyboard.press('Enter'); await pc.keyboard.press('Enter'); await pc.keyboard.type('Long ' + 'words '.repeat(60)); await pc.keyboard.press('Enter'); await slash('database', 'Database'); await pc.locator('.embed-title').waitFor(); await pc.waitForTimeout(300)
  const off = []
  for (const n of ['Big', 'Middle', 'Small', 'Plain', 'Bullet', 'Quote', 'Called', 'Long', 'db']) {
    const l = n === 'db' ? pc.locator('.embed-title') : pc.locator('.bn-editor .bn-inline-content', { hasText: n }); await l.hover({ position: { x: 5, y: 8 } }); await pc.waitForTimeout(350)
    const [, y] = await mid(pc.locator('.bn-side-menu [draggable=true]').first()), want = await l.evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); const q = e.matches('.embed-title') ? e.getBoundingClientRect() : r.getClientRects()[0]; return q.top + q.height / 2 }); if (Math.abs(y - want) > 3) off.push(`${n} ${(y - want).toFixed(1)}`)
    if (n === 'Big' || n === 'db') await shot(pc, 'level-' + n)
  }
  assert.deepEqual(off, [])
})
await step('right-click a page in the sidebar', async () => { await right(pc.locator('.node', { hasText: 'Notes' })); await btn('Duplicate', pop()).waitFor(); await h.closePops() })
await step('turn several blocks into something else, colour and move them', async () => {
  await h.newPage('Page', 'Shelf'); await h.newPage('Page', 'Pile'); const ed = pc.locator('.main .bn-editor').first(); await ed.click(); await pc.keyboard.type('red'); await pc.keyboard.press('Enter'); await pc.keyboard.type('green'); await pc.keyboard.press('Enter'); await pc.keyboard.type('blue')
  const all = async () => { await pc.keyboard.press('Escape'); await pc.locator('.picked-bar').waitFor({ timeout: 1000 }).catch(() => {}) }, b = await ed.boundingBox(), first = await ed.locator('.bn-block-content').nth(0).boundingBox(), second = await ed.locator('.bn-block-content').nth(1).boundingBox(); void [all, b]
  const pick = async () => { await pc.mouse.move(first.x - 60, first.y - 4); await pc.mouse.down(); await pc.mouse.move(first.x + 120, second.y + 12, { steps: 6 }); await pc.mouse.up(); await pc.locator('.picked-bar', { hasText: '2 selected' }).waitFor() }
  await pick(); await btn('Turn into', pc.locator('.picked-bar')).click(); await btn('To-do', pop()).click(); await poll(() => ed.locator('[data-content-type=checkListItem]').count(), 2); await pc.keyboard.press('Escape')
  await pick(); await btn('Colour', pc.locator('.picked-bar')).click(); await shot(pc, 'picked-colour'); await btn('Background: blue', pop()).click(); await poll(() => ed.locator('.bn-block-content[data-background-color=blue]').count(), 2); await pc.keyboard.press('Escape')
  await pick(); await btn('Move to', pc.locator('.picked-bar')).click(); await pc.getByLabel('Page to move to').fill('shelf'); await pc.keyboard.press('Enter'); await pc.locator('.toast', { hasText: 'Moved to Shelf' }).waitFor(); await poll(async () => (await ed.innerText()).trim(), 'blue')
})
await finish()
