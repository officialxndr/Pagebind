// Property types: node tests/e2e-types.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(18995), { shot, step, finish, device, U, down, up } = K
const { pc, pop, btn, slash, newPage, row, addProp, closePops, cell, addView, poll, val, says } = await helpers(K)
void [slash, row, addProp, cell, addView, poll, val, says]

await step('every property type can be added', async () => {
  await newPage('Database', 'Contacts'); await row('Dee'); await pc.locator('.grid th.plus button').click(); const names = (await pop().locator('.types .item').allInnerTexts()).map(t => t.trim()); await shot(pc, 'types'); await closePops()
  assert.deepEqual(names, ['Text', 'Number', 'Select', 'Multi-select', 'Status', 'Date', 'Person', 'Files & media', 'Checkbox', 'URL', 'Email', 'Phone', 'Place', 'Formula', 'Relation', 'Rollup', 'Created time', 'Created by', 'Last edited time', 'Last edited by', 'Button', 'ID'])
  for (const n of names) { await addProp(n, 'My ' + n); await closePops() }
  await pc.locator('.grid th', { hasText: 'My Button' }).waitFor()
})
await step('IDs count up, are never used twice, and can have a prefix', async () => {
  await newPage('Database', 'Tickets'); for (const n of ['Ann', 'Bob']) await row(n); await addProp('ID', 'Ref'); await pop().getByLabel('Prefix').fill('TASK'); await closePops(); const ids = async () => (await pc.locator('.grid .row-id').allInnerTexts()).join(' ')
  await poll(ids, 'TASK-1 TASK-2'); await row('Cy'); await poll(ids, 'TASK-1 TASK-2 TASK-3'); await shot(pc, 'ids')
  await pc.locator('.grid tbody tr').filter({ has: pc.locator('input[value=Cy]') }).click({ button: 'right', position: { x: 60, y: 10 } }); await btn('Duplicate', pop()).click(); await closePops(); await poll(ids, 'TASK-1 TASK-2 TASK-3 TASK-4')
  await btn('Property: Ref').click(); await btn(/^Type/, pop()).click(); await btn('Text', pop().locator('.types')).click(); await closePops(); await val('Bob', 4, 'TASK-2'); await btn('Property: Ref').click(); await btn(/^Type/, pop()).click(); await btn('ID', pop().locator('.types')).click(); await closePops(); await poll(ids, '1 2 3 4')
})
await step('email and phone', async () => {
  await newPage('Database', 'People'); for (const n of ['Dee', 'Eli']) await row(n)
  await addProp('Email', 'Mail'); await closePops(); await addProp('Phone', 'Call'); await closePops()
  await cell('Dee', 4).locator('input').fill('dee@example.com'); await pc.keyboard.press('Enter'); await cell('Eli', 4).locator('input').fill('ask Dee'); await pc.keyboard.press('Enter'); await cell('Dee', 5).locator('input').fill('+1 (555) 010-7788 ext 12'); await pc.keyboard.press('Enter')
  assert.equal(await cell('Dee', 4).locator('a').getAttribute('href'), 'mailto:dee@example.com'); assert.equal(await cell('Dee', 5).locator('a').getAttribute('href'), 'tel:+15550107788;ext=12'); assert.equal(await cell('Eli', 4).locator('a').count(), 0)
  await btn('Property: Mail').click(); await btn(/^Type/, pop()).click(); await btn('Text', pop().locator('.types')).click(); await closePops(); await val('Eli', 4, 'ask Dee')
  await btn('Property: Mail').click(); await btn(/^Type/, pop()).click(); await btn('Email', pop().locator('.types')).click(); await pc.locator('.toast', { hasText: '1 value does not fit as email' }).waitFor(); await closePops(); await val('Dee', 4, 'dee@example.com'); await val('Eli', 4, '')
  await addView('Form'); await pc.locator('.form-view > .field input').first().fill('Fay'); await pc.getByLabel('Mail', { exact: true }).fill('nope'); await btn('Submit').click(); await pc.getByText('This does not look like an email address').waitFor(); await pc.getByLabel('Mail', { exact: true }).fill('fay@example.com'); await btn('Submit').click(); await pc.locator('.toast', { hasText: 'Added to People' }).waitFor(); await btn('Table').click(); await val('Fay', 4, 'fay@example.com')
})
await step('a select becomes a status, and what counts as done is a choice', async () => {
  await newPage('Database', 'Orders'); for (const n of ['One', 'Two']) await row(n)
  await addProp('Select', 'Step'); await closePops(); for (const [r, o] of [['One', 'Shipped'], ['Two', 'Packing']]) { await btn(`Step of ${r}`).click(); await pop().locator('.pop-q').fill(o); await pc.keyboard.press('Enter'); await closePops() }
  await btn('Property: Status').click(); await btn('Delete property', pop()).click() // so Step is the only status
  await btn('Property: Step').click(); await btn(/^Type/, pop()).click(); await btn('Status', pop().locator('.types')).click(); await pop().getByLabel('Shipped counts as').waitFor(); assert.equal(await pop().getByLabel('Shipped counts as').inputValue(), 'done'); assert.equal(await pop().getByLabel('Packing counts as').inputValue(), 'doing'); await shot(pc, 'status-settings'); await closePops()
  await btn('Step of One').getByText('Shipped').waitFor(); await btn('Step of Two').click(); await pop().locator('h4', { hasText: 'Done' }).waitFor(); await shot(pc, 'status-pick'); await closePops()
  await addView('Dashboard'); await pc.locator('.figure', { hasText: '50%' }).waitFor(); await btn('Table').click()
  await btn('Property: Step').click(); await pop().getByLabel('Packing counts as').selectOption('done'); await closePops(); await btn('Dashboard').click(); await pc.locator('.figure', { hasText: '100%' }).waitFor()
  await addView('Board'); await pc.locator('.board', { hasText: 'Shipped' }).waitFor()
})
await step('created by and last edited by, with two people', async () => {
  await pc.keyboard.press('Control+,'); await btn('People').click(); const d = pc.locator('dialog'); await d.getByLabel('Name', { exact: true }).fill('Bob'); await d.getByLabel('Username').fill('bob'); await d.getByLabel(/Starting password/).fill('battery staple'); await btn('Add person', d).click(); await pc.getByLabel('Share this space with').selectOption({ label: 'Bob' }); await pc.getByLabel('Role of Bob').waitFor(); await pc.waitForTimeout(300); await pc.keyboard.press('Escape')
  await newPage('Database', 'Shared'); for (const n of ['Red', 'Blue']) await row(n); for (const t of ['Created by', 'Last edited by', 'Created time', 'Last edited time']) { await addProp(t, t); await closePops() }
  await cell('Red', 4).getByText('Ann').waitFor(); await cell('Red', 5).getByText('Ann').waitFor(); assert.match(await cell('Red', 6).innerText(), /\d:\d\d/)
  const bob = await K.device({ viewport: { width: 1360, height: 900 } }); await bob.goto(K.U); await bob.getByLabel('Username').fill('bob'); await bob.getByLabel('Password').fill('battery staple'); await btn('Sign in', bob).click(); await bob.locator('.title').waitFor(); await bob.goto(pc.url()); await bob.locator('.grid input[value="Blue"]').waitFor()
  const at = n => bob.locator('.grid tbody tr', { has: bob.locator(`input[value="${n}"]`) })
  await at('Blue').hover(); await at('Blue').getByRole('button', { name: 'Open', exact: true }).click(); await bob.locator('.bn-editor').waitFor(); await bob.waitForTimeout(1800); await cell('Blue', 5).getByText('Ann').waitFor() // only looking changes nothing
  await bob.goBack(); await btn('Status of Red', bob).click(); await btn('Done', bob.locator('.pop')).click(); await cell('Red', 5).getByText('Bob').waitFor(); await cell('Red', 4).getByText('Ann').waitFor()
  await bob.locator('.add-row').last().click(); await bob.waitForTimeout(90); await bob.keyboard.type('Green'); await bob.keyboard.press('Enter'); await cell('Green', 4).getByText('Bob').waitFor(); await shot(pc, 'people-columns')
  await pc.getByTitle('Filter').click(); await btn(/Add a filter/, pop()).click(); await pop().getByLabel('Property').selectOption({ label: 'Created by' }); await pop().getByLabel('Value').selectOption({ label: 'Me' }); await closePops(); await poll(() => pc.locator('.grid tbody tr[data-row]').count(), 2)
})
await step('two devices that number items while apart end up without doubles', async () => {
  await pc.locator('.node', { hasText: 'Tickets' }).first().locator('a').click(); await poll(() => pc.locator('.main .title').inputValue(), 'Tickets'); const two = await device({ viewport: { width: 1300, height: 850 } }); await two.goto(U); await two.getByLabel('Username').fill('ann'); await two.getByLabel('Password').fill('correct horse'); await btn('Sign in', two).click(); await two.locator('.node', { hasText: 'Tickets' }).first().locator('a').click()
  const ids = p => p.locator('.grid .row-id').allInnerTexts().then(l => l.join(' ')); await poll(() => ids(two), '1 2 3 4'); await down(); await pc.getByText('Working offline').waitFor(); await two.getByText('Working offline').waitFor()
  for (const [p, l] of [[pc, ['Here 1', 'Here 2']], [two, ['There 1', 'There 2']]]) { for (const n of l) { await p.locator('.add-row').last().click(); await p.waitForTimeout(90); await p.keyboard.type(n); await p.keyboard.press('Enter') } await poll(() => ids(p), '1 2 3 4 5 6') }
  await up(); await pc.getByText('Synced').waitFor({ timeout: 25000 }); await two.getByText('Synced').waitFor({ timeout: 25000 }); await pc.locator('input[value="There 2"]').waitFor(); await two.locator('input[value="Here 2"]').waitFor(); await pc.waitForTimeout(1200)
  const all = async p => (await ids(p)).split(' ').map(Number).sort((a, b) => a - b).join(' '); const a = await ids(pc); assert.equal(new Set(a.split(' ')).size, 8, a); assert.equal(await all(pc), await all(two)); assert.equal(await cell('Here 1', 4).innerText(), '5')
})
await step('the window where a date is set', async () => {
  await newPage('Database', 'Visits'); for (const n of ['Oslo', 'Rome']) await row(n); const c = cell('Oslo', 3), text = async () => (await c.innerText()).trim(), on = l => pop().getByLabel(l, { exact: true }), day = d => pop().locator(`[data-date="${d}"]`), open = async () => { await closePops(); await c.locator('button.cell').click() }
  await open(); assert.equal(await pop().locator('[data-date]').count(), 42); await on('Date').fill('2/20/2027'); await pc.keyboard.press('Enter'); await poll(text, 'Feb 20, 2027')
  await open(); assert.equal(await on('Date').inputValue(), '02/20/2027'); await poll(() => pc.evaluate(() => getSelection().toString() || document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)), '02/20/2027'); await pop().getByText('Feb 2027').waitFor(); await shot(pc, 'date-pick')
  await day('2027-02-23').click(); await poll(text, 'Feb 23, 2027'); await btn('Next month', pop()).click(); await pop().getByText('Mar 2027').waitFor(); await btn('Previous month', pop()).click()
  await day('2027-02-23').focus(); await pc.keyboard.press('ArrowDown'); await pop().getByText('Mar 2027').waitFor(); await pc.keyboard.press('ArrowRight'); await pc.keyboard.press('Enter'); await poll(text, 'Mar 3, 2027'); await pc.keyboard.press('PageDown'); await pop().getByText('Apr 2027').waitFor()
  await on('Date').fill('someday'); await pc.keyboard.press('Enter'); await pc.locator('.toast', { hasText: 'is not a date' }).waitFor(); await on('Date').fill('3/3/2027'); await pc.keyboard.press('Enter'); await poll(text, 'Mar 3, 2027')
  // to another day, forwards and backwards
  await open(); await on('End date').check(); await day('2027-03-06').click(); await poll(text, 'Mar 3, 2027 → Mar 6, 2027'); assert.equal(await pop().locator('.date-grid .in').count(), 4); await day('2027-03-04').click(); await poll(text, 'Mar 4, 2027 → Mar 6, 2027')
  await on('End').fill('3/1/2027'); await pc.keyboard.press('Enter'); await pc.locator('.toast', { hasText: 'The end is before the start' }).waitFor(); await poll(text, 'Mar 4, 2027 → Mar 6, 2027'); await on('End').fill('3/8/2027'); await pc.keyboard.press('Enter')
  await open(); await on('Include time').check(); await on('Start time').fill('14:30'); await on('End time').fill('16:00'); await pc.waitForTimeout(250); await shot(pc, 'date-pick-span'); await pc.keyboard.press('Enter'); await poll(text, 'Mar 4, 2027, 2:30 PM → Mar 8, 2027, 4:00 PM')
  await open(); await on('End date').uncheck(); await poll(text, 'Mar 4, 2027, 2:30 PM'); await on('Include time').uncheck(); await poll(text, 'Mar 4, 2027')
  // how it is written, and reminders, belong to the whole property
  await btn(/^Date format/, pop()).click(); await shot(pc, 'date-pick-format'); await btn(/^Day\/Month\/Year/, pop()).click(); await poll(text, '04/03/2027'); assert.equal(await on('Date').inputValue(), '04/03/2027'); await on('Date').fill('5/3/2027'); await pc.keyboard.press('Enter'); await poll(text, '05/03/2027')
  await open(); await btn(/^Remind/, pop()).click(); await btn('The day before, at 9:00', pop()).click(); await btn(/^Remind.*The day before/, pop()).waitFor(); await closePops(); await btn('Property: Due').click(); assert.equal(await pop().getByLabel('Remind').inputValue(), 'before'); assert.equal(await pop().getByLabel('Date format').inputValue(), 'dmy'); await closePops()
  await open(); await btn('Clear', pop()).click(); await poll(text, 'Empty'); assert.equal(await pc.locator('.pop').count(), 0); await open(); await btn('Today', pop()).click(); await closePops(); const t = new Date(), two = n => String(n).padStart(2, '0'); await poll(text, `${two(t.getDate())}/${two(t.getMonth() + 1)}/${t.getFullYear()}`)
  await pc.setViewportSize({ width: 390, height: 780 }); await open(); await shot(pc, 'date-pick-phone'); await closePops(); await pc.setViewportSize({ width: 1360, height: 900 })
})
await finish()
