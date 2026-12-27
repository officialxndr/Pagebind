// Drives the built app in Chrome: node tests/e2e.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit, PNG } from './kit.mjs'
const { U, up, down, device, shot, step, finish } = await kit(18990)
const pc = await device({ viewport: { width: 1360, height: 860 } }), ph = await device({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
const slash = async (p, w, title) => { await p.keyboard.type('/' + w); await p.getByRole('option', { name: title }).first().click() }

await step('first run: create the admin account', async () => {
  await pc.goto(U); await pc.getByLabel('Your name').fill('Ann'); await shot(pc, 'welcome'); await pc.getByLabel('Username').fill('ann'); await pc.getByLabel(/Password/).fill('correct horse'); await pc.getByRole('button', { name: 'Create account' }).click()
  await pc.locator('.title').waitFor(); await pc.getByText('Synced').waitFor()
})
await step('write a page: title, text, markdown, callout, date', async () => {
  await pc.locator('.title').fill('Backyard studio'); await pc.locator('.bn-editor').click()
  await pc.keyboard.type('An insulated studio at the end of the garden.'); await pc.keyboard.press('Enter')
  await pc.keyboard.type('## This week'); await pc.keyboard.press('Enter'); await pc.keyboard.type('[] Check the roof panels'); await pc.keyboard.press('Enter'); await pc.keyboard.press('Enter')
  await slash(pc, 'callout', /Callout/); await pc.keyboard.type('Keep the thirtieth clear.'); await pc.locator('.callout', { hasText: 'thirtieth' }).waitFor()
  await pc.keyboard.press('Enter'); await pc.keyboard.type('Due @tomor'); await pc.getByRole('option', { name: 'Tomorrow' }).click(); await pc.locator('.mention.date').waitFor()
  assert.equal(await pc.locator('.bn-editor h2').count(), 1)
})
await step('insert a database in the page, add rows, change a status', async () => {
  await pc.keyboard.press('Enter'); await slash(pc, 'datab', /^Database/); await pc.locator('.embed .grid').waitFor()
  for (const n of ['Pour the slab', 'Frame the walls', 'Fit the roof']) { await pc.locator('.embed .add-row').click(); await pc.waitForTimeout(80); await pc.keyboard.type(n); await pc.keyboard.press('Enter') }
  await pc.getByRole('button', { name: 'Status of Pour the slab' }).click(); await pc.locator('.pop').getByRole('button', { name: 'Done' }).click()
  await pc.getByRole('button', { name: 'Status of Fit the roof' }).click(); await pc.locator('.pop input').fill('Waiting'); await pc.keyboard.press('Enter'); await pc.locator('.grid .chip', { hasText: 'Waiting' }).waitFor()
  await shot(pc, 'page')
})
await step('board: drag a card between columns', async () => {
  await pc.locator('.embed-title').click(); await pc.locator('.page.db').waitFor(); await pc.getByRole('button', { name: 'Board', exact: true }).click()
  const card = pc.locator('.card', { hasText: 'Frame the walls' }), to = pc.locator('.board section', { hasText: 'In progress' }), a = await card.boundingBox(), t = await to.boundingBox()
  await pc.mouse.move(a.x + 30, a.y + 15); await pc.mouse.down(); await pc.mouse.move(t.x + 60, t.y + 60, { steps: 6 }); await pc.mouse.up()
  await to.locator('.card', { hasText: 'Frame the walls' }).waitFor(); await shot(pc, 'board')
})
await step('filter, calendar, and a row as a page', async () => {
  await pc.getByRole('button', { name: 'Table', exact: true }).click(); await pc.getByRole('button', { name: 'Filter', exact: true }).click(); await pc.getByRole('button', { name: 'Add a filter' }).click(); await pc.getByLabel('Value').selectOption({ label: 'Done' })
  await pc.keyboard.press('Escape'); await pc.waitForTimeout(100); assert.equal(await pc.locator('.grid tbody tr').count(), 1)
  await pc.getByRole('button', { name: /^Filter/ }).click(); await pc.getByLabel('Remove filter').click(); await pc.keyboard.press('Escape')
  await pc.getByLabel('Add a view').click(); await pc.locator('.pop').getByRole('button', { name: 'Calendar' }).click(); await pc.locator('.cal .today').hover(); await pc.locator('.cal .today .cal-add').click()
  await pc.locator('.peek .page.row').waitFor(); await pc.locator('.peek .title').fill('Order the door'); await pc.locator('.peek .bn-editor').click(); await pc.keyboard.type('Glazed, facing south.'); await shot(pc, 'row')
  await pc.keyboard.press('Escape'); await pc.keyboard.press('Escape'); await pc.locator('.peek').waitFor({ state: 'detached' }); await pc.locator('.main').getByRole('button', { name: 'Calendar', exact: true }).click(); await pc.locator('.event', { hasText: 'Order the door' }).waitFor(); await shot(pc, 'calendar')
  await pc.locator('.title').fill('Build tasks')
})
await step('phone signs in and has everything', async () => {
  await ph.goto(U); await ph.getByLabel('Username').fill('ann'); await ph.getByLabel('Password').fill('correct horse'); await ph.getByRole('button', { name: 'Sign in' }).click()
  await ph.locator('.title').waitFor(); await ph.locator('.bn-editor', { hasText: 'insulated studio' }).waitFor(); await ph.locator('.embed .grid').waitFor(); await ph.waitForTimeout(1500); await shot(ph, 'phone-page')
  assert.ok(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
await step('live edits travel both ways', async () => {
  await pc.goto(await ph.url()); await pc.locator('.bn-editor', { hasText: 'insulated' }).waitFor()
  await ph.locator('.bn-editor p').first().click(); await ph.keyboard.press('End'); await ph.keyboard.type(' From phone.'); await pc.locator('.bn-editor', { hasText: 'From phone.' }).waitFor()
})
await step('offline: phone edits an unopened page with the server down, then both meet', async () => {
  await ph.evaluate(() => navigator.serviceWorker.ready); await ph.waitForTimeout(2500)
  await down(); await pc.getByText('Working offline').waitFor()
  await ph.reload(); await ph.locator('.title').waitFor()
  await ph.locator('.bottom').getByText('Search').click(); await ph.locator('.finder input').fill('glazed'); await ph.locator('.hits button', { hasText: 'Order the door' }).click()
  await ph.locator('.bn-editor', { hasText: 'facing south' }).click(); await ph.keyboard.press('End'); await ph.keyboard.type(' Offline note.'); await ph.waitForTimeout(1200)
  await pc.locator('.bn-editor p').first().click(); await pc.keyboard.press('End'); await pc.keyboard.type(' PC offline.'); await pc.waitForTimeout(900)
  await up(); await ph.waitForTimeout(500)
  await pc.getByText('Synced').waitFor({ timeout: 25000 })
  await pc.keyboard.press('Control+k'); const q = pc.locator('.finder input'); await q.fill('Offline note'); await pc.locator('.hits button', { hasText: 'Order the door' }).waitFor({ timeout: 25000 }); await pc.keyboard.press('Escape')
})
await step('attachment uploads and shows on the other device', async () => {
  await pc.locator('.head').hover(); await pc.getByRole('button', { name: 'Add cover' }).click(); await pc.locator('.cover-pick').getByRole('button', { name: 'Upload' }).click(); await pc.locator('.cover-pick input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG }); await pc.locator('img.cover').waitFor()
  const url = pc.url(); await ph.goto(url); await ph.locator('img.cover').waitFor({ timeout: 15000 })
  await pc.getByRole('button', { name: 'Change cover' }).click(); await pc.getByLabel('Cover: hills').click()
})
await step('trash, undo, sidebar nesting, backlinks', async () => {
  await pc.getByLabel('New page or database').click(); await pc.locator('.pop').getByRole('button', { name: 'Page' }).click(); await pc.locator('.crumbs', { hasText: 'Untitled' }).waitFor(); await pc.waitForTimeout(150); await pc.locator('.title').fill('House manual'); await pc.locator('.bn-editor').click(); await pc.keyboard.type('See @Backyard'); await pc.getByRole('option', { name: /Backyard studio/ }).click(); await pc.waitForTimeout(1000)
  await pc.locator('.node', { hasText: 'Backyard studio' }).locator('a').click(); await pc.locator('.refs', { hasText: 'House manual' }).waitFor()
  const n = pc.locator('.node', { hasText: 'House manual' }), a = await n.boundingBox(), t = await pc.locator('.node', { hasText: 'Backyard studio' }).boundingBox()
  await pc.mouse.move(a.x + 60, a.y + 15); await pc.mouse.down(); await pc.mouse.move(t.x + 60, t.y + 17, { steps: 5 }); await pc.mouse.up(); await pc.locator('.tree ul ul .node', { hasText: 'House manual' }).waitFor()
  await pc.locator('.node', { hasText: 'House manual' }).hover(); await pc.getByLabel('More for House manual').click(); await pc.getByRole('button', { name: 'Move to trash' }).click(); await pc.locator('.toast button').click(); await pc.locator('.node', { hasText: 'House manual' }).waitFor()
})
await step('appearance: dark, accent, font', async () => {
  await pc.keyboard.press('Control+,'); await pc.getByRole('button', { name: 'Slate blue', exact: true }).click(); await pc.getByLabel('Orange').click(); await pc.waitForTimeout(700); await shot(pc, 'settings-dark'); await pc.getByRole('button', { name: /^Lora/ }).click(); await pc.getByLabel('Close settings').click(); await pc.waitForTimeout(500)
  assert.match(await pc.evaluate(() => getComputedStyle(document.querySelector('.bn-editor')).fontFamily), /Lora/); await shot(pc, 'dark-page')
  await pc.reload(); await pc.locator('.title').waitFor(); assert.equal(await pc.evaluate(() => document.documentElement.dataset.theme), 'dark')
})
await step('people and backups', async () => {
  await pc.keyboard.press('Control+,'); await pc.getByRole('button', { name: 'People' }).click(); await pc.locator('dialog').getByLabel('Name', { exact: true }).fill('Bob'); await pc.getByLabel('Username').fill('bob'); await pc.getByLabel(/Starting password/).fill('battery staple'); await pc.getByRole('button', { name: 'Add person' }).click()
  await pc.getByLabel('Share this space with').selectOption({ label: 'Bob' }); await pc.getByLabel('Role of Bob').selectOption('viewer'); await pc.waitForTimeout(400); await shot(pc, 'people')
  await pc.getByRole('button', { name: 'Backups' }).click(); await pc.getByRole('button', { name: 'Back up now' }).click(); await pc.getByRole('button', { name: 'Download' }).waitFor(); await shot(pc, 'backups'); await pc.getByRole('button', { name: 'Sync', exact: true }).click(); await pc.waitForTimeout(200); await shot(pc, 'sync')
})
await step('a viewer sees the shared space but cannot edit', async () => {
  const bob = await device({ viewport: { width: 1100, height: 800 } }); await bob.goto(U); await bob.getByLabel('Username').fill('bob'); await bob.getByLabel('Password').fill('battery staple'); await bob.getByRole('button', { name: 'Sign in' }).click()
  await bob.getByText('View only').first().waitFor(); await bob.locator('.bn-editor').waitFor(); assert.equal(await bob.locator('.bn-editor').getAttribute('contenteditable'), 'false'); await shot(bob, 'viewer')
})
await shot(ph, 'phone-row'); await ph.locator('.bottom').getByText('Pages').click(); await ph.waitForTimeout(300); await shot(ph, 'phone-side')
await finish()
