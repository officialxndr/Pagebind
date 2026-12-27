// Home, reminders in text, moving things, and a look at a linked page: node tests/e2e-home.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(19013), { shot, step, finish, errors } = K
const { pc, pop, btn, slash, newPage, row, addProp, closePops, cell, poll } = await helpers(K)
const day = n => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
const open = n => pc.locator('.tree .node', { hasText: n }).first().locator('a').click(), editor = () => pc.locator('.main .bn-editor').first(), home = () => btn('Home', pc.locator('.side-top')).click()

await step('home shows what is waiting, and ticks it off', async () => {
  await home(); await pc.getByText('Nothing is waiting for you').waitFor(); await pc.locator('.recent a', { hasText: 'Welcome' }).waitFor(); await shot(pc, 'h-empty')
  await newPage('Database', 'Chores'); for (const n of ['Bins', 'Windows', 'Gutters', 'Attic', 'Far off']) await row(n)
  for (const [n, d] of [['Bins', -2], ['Windows', 0], ['Gutters', 3], ['Far off', 40]]) await cell(n, 3).locator('input').fill(day(d)); await btn('Who of Attic').click(); await btn('Ann', pop()).click()
  await home(); const part = n => pc.locator('.waiting section', { hasText: n }); await part('Late').getByText('Bins').waitFor(); await part('Today').getByText('Windows').waitFor(); await part('Next 7 days').getByText('Gutters').waitFor(); await part('No date yet').getByText('Attic').waitFor(); assert.equal(await pc.getByText('Far off').count(), 0); await shot(pc, 'h-home')
  await btn('Mark Bins as done').click(); await poll(() => part('Late').count(), 0); await pc.locator('.toast button').click(); await part('Late').getByText('Bins').waitFor()
  await btn(/^Windows/).click(); await pc.locator('.peek .props').waitFor(); await pc.locator('.peek').getByLabel('Close', { exact: true }).click(); await pc.locator('.recent a', { hasText: 'Chores' }).click(); await pc.locator('.grid').waitFor()
})
await step('a date in the text that brings itself up', async () => {
  await newPage('Page', 'Letters'); await editor().click(); await pc.keyboard.type('Write to the council @remind tomorrow 9am'); await pc.getByRole('option', { name: /Remind me: Tomorrow, 9:00/ }).waitFor(); await shot(pc, 'h-remind'); await pc.keyboard.press('Enter'); const chip = editor().locator('.mention.date'); await chip.getByText('Tomorrow, 9:00').waitFor()
  await chip.click(); await pop().getByLabel('Date', { exact: true }).fill(day(-1)); await pop().getByLabel('Time', { exact: true }).fill('08:30'); await shot(pc, 'h-date'); await closePops(); await poll(() => editor().locator('.mention.date.late').count(), 1)
  await pc.locator('.side-top .badge').waitFor({ timeout: 25_000 }); await btn(/^Inbox/, pc.locator('.side-top')).click(); await pc.locator('.inbox .hits button', { hasText: 'Letters' }).getByText('Reminder: ').waitFor(); await pc.keyboard.press('Escape')
  await chip.click(); await pop().getByLabel('Remind me').uncheck(); await closePops(); await poll(() => editor().locator('.mention.date.late').count(), 0)
  await editor().locator('.bn-block-outer').last().click(); await pc.keyboard.press('Control+End'); await pc.keyboard.press('Enter'); await slash('remin', /^Reminder/); await poll(() => editor().locator('.mention.date').count(), 2)
})
await step('a look at a linked page', async () => {
  await pc.keyboard.press('Control+End'); await pc.keyboard.press('Enter'); await pc.keyboard.type('See [[Welc'); await pc.getByRole('option', { name: 'Welcome' }).click(); await editor().locator('.mention', { hasText: 'Welcome' }).hover(); await pc.locator('.page-peek', { hasText: 'Welcome' }).waitFor(); await shot(pc, 'h-peek'); await pc.mouse.move(700, 20); await poll(() => pc.locator('.page-peek').count(), 0)
})
await step('move a page, and an item to another database', async () => {
  await pc.getByTitle('Page options').first().click(); await btn('Move to', pop()).click(); await pc.getByLabel('Where to move it').fill('welc'); await shot(pc, 'h-move'); await pc.keyboard.press('Enter'); await pc.locator('.crumbs a', { hasText: 'Welcome' }).waitFor(); await pc.locator('.toast button', { hasText: 'Undo' }).click(); await poll(() => pc.locator('.crumbs a').count(), 0)
  await newPage('Database', 'Garden'); await row('Weeds'); await open('Chores'); await btn('Status of Gutters').click(); await pop().locator('.pop-q').fill('Blocked'); await pc.keyboard.press('Enter'); await btn('Status of Attic').click(); await btn('Blocked', pop()).click(); await closePops()
  for (const n of ['Gutters', 'Attic']) { await cell(n, 0).hover(); await pc.getByRole('checkbox', { name: `Select ${n}` }).click() } await btn('Move to', pc.locator('.picked-bar')).click(); await pc.getByLabel('Where to move it').fill('gard'); await pc.keyboard.press('Enter'); await poll(() => pc.locator('tr[data-row]').count(), 3)
  await open('Garden'); await btn('Status of Gutters').getByText('Blocked').waitFor(); await btn('Status of Attic').getByText('Blocked').waitFor(); assert.equal(await cell('Gutters', 3).locator('input').inputValue(), day(3)); await btn('Status of Weeds').click(); assert.equal(await btn('Blocked', pop()).count(), 1); await closePops(); await shot(pc, 'h-moved')
  await pc.locator('.toast button', { hasText: 'Undo' }).click(); await poll(() => pc.locator('tr[data-row]').count(), 1); await open('Chores'); await btn('Status of Attic').getByText('Blocked').waitFor()
})
await step('a page and what is inside it, to another space', async () => {
  await newPage('Page', 'Attic box'); await editor().click(); await pc.keyboard.type('Old letters'); await pc.keyboard.press('Enter'); await slash('database', /^Database/); await pc.locator('.embed .add-row').last().waitFor(); await pc.locator('.embed .add-row').last().click(); await pc.waitForTimeout(100); await pc.keyboard.type('Photo album'); await pc.keyboard.press('Enter'); await pc.waitForTimeout(900); const url = pc.url()
  await pc.getByTitle('Switch space').click(); await btn('New space', pop()).click(); await pc.locator('.switch-btn', { hasText: 'New space' }).waitFor(); await pc.goto(url); await editor().getByText('Old letters').waitFor()
  await pc.getByTitle('Page options').first().click(); await btn('Move to', pop()).click(); await pc.locator('.hits').getByText('To another space').waitFor(); await shot(pc, 'h-space'); await btn(/^New space/, pc.locator('.hits')).click(); await pc.locator('.toast', { hasText: 'moved to New space' }).waitFor()
  await pc.locator('.switch-btn', { hasText: 'New space' }).waitFor(); await editor().getByText('Old letters').waitFor(); await pc.locator('.embed input[value="Photo album"]').waitFor(); await pc.locator('.toast button', { hasText: 'Undo' }).click(); await pc.locator('.switch-btn', { hasText: 'Home' }).waitFor(); await editor().getByText('Old letters').waitFor(); await pc.locator('.embed input[value="Photo album"]').waitFor(); await poll(() => pc.locator('.tree .node', { hasText: 'Attic box' }).count(), 1)
})
await step('search, narrowed', async () => {
  await pc.keyboard.press('Control+k'); const f = pc.locator('.finder'), n = () => f.locator('.hits button').count(); await f.locator('input').fill('photo'); await f.locator('.hits button', { hasText: 'Photo album' }).locator('mark').waitFor(); await f.locator('.path', { hasText: 'Attic box' }).waitFor(); await shot(pc, 'h-find'); await btn('Pages', f).click(); await poll(n, 0); await btn('Items', f).click(); await poll(n, 1); await btn('Items', f).click(); await f.locator('input').fill('letters'); await poll(async () => await n() > 1, true); await btn('Names only', f).click(); await poll(n, 1); await btn('Names only', f).click(); await btn('Inside Attic box', f).click(); await poll(n, 0); await f.locator('input').fill(''); await poll(async () => await n() >= 2, true); await pc.keyboard.press('Escape')
})
await step('the trash: find, bring back, empty', async () => {
  for (const n of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) { await newPage('Page', n); await pc.getByTitle('Page options').first().click(); await btn('Move to trash', pop()).click() } await btn('Trash').click(); await pc.getByLabel('Find in the trash').fill('thr'); await poll(() => pc.locator('.trash .rows > div').count(), 1); await btn('Restore', pc.locator('.trash')).click(); await poll(() => pc.locator('.trash .rows > div').count(), 0); await pc.getByLabel('Find in the trash').fill('')
  await shot(pc, 'h-trash'); await btn('Empty the trash').click(); await btn('Delete all').click(); await pc.getByText('The trash is empty').waitFor(); await btn('Close', pc.locator('.trash')).click(); await pc.locator('.tree .node', { hasText: 'Three' }).waitFor()
})
await step('on a phone', async () => {
  await pc.setViewportSize({ width: 390, height: 800 }); await btn('Home', pc.locator('.bottom')).click(); await pc.locator('.waiting').waitFor(); await pc.waitForTimeout(300); await shot(pc, 'h-phone')
})
void [errors, addProp]
await finish()
