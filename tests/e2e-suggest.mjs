// Suggested edits between two people: node tests/e2e-suggest.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
import { helpers } from './helpers.mjs'
const K = await kit(19015), { shot, step, finish, device, U } = K
const { pc, pop, btn, newPage, poll } = await helpers(K)
const ed = p => p.locator('.main .page > .col .bn-editor').first(), text = p => ed(p).evaluate(e => [...e.querySelectorAll('.bn-inline-content')].map(x => x.textContent).filter(Boolean).join('|')), line = (p, t) => ed(p).locator('.bn-block-content', { hasText: t }).first(), menu = async (p, n) => { await p.locator('.main').getByTitle('Page options').first().click(); await btn(n, p.locator('.pop').last()).click() }
let bob
await step('a second person', async () => {
  await newPage('Page', 'Rules of the house'); await ed(pc).click(); for (const t of ['Shoes off at the door', 'Quiet after ten', 'Feed the cat twice', 'Last one out locks up']) { await pc.keyboard.type(t); await pc.keyboard.press('Enter') } await pc.waitForTimeout(1200)
  await pc.keyboard.press('Control+,'); await btn('People').click(); const d = pc.locator('dialog'); await d.getByLabel('Name', { exact: true }).fill('Bob'); await d.getByLabel('Username').fill('bob'); await d.getByLabel(/Starting password/).fill('battery staple'); await btn('Add person', d).click(); await pc.getByLabel('Share this space with').selectOption({ label: 'Bob' }); await pc.getByLabel('Role of Bob').waitFor(); await pc.waitForTimeout(300); await pc.keyboard.press('Escape')
  bob = await device({ viewport: { width: 1360, height: 900 } }); await bob.goto(U); await bob.getByLabel('Username').fill('bob'); await bob.getByLabel('Password').fill('battery staple'); await btn('Sign in', bob).click(); await bob.locator('.title').waitFor(); await bob.goto(pc.url()); await line(bob, 'Quiet after ten').waitFor()
})
await step('change a copy, and hand it in', async () => {
  await menu(bob, 'Suggest changes'); await bob.getByText('You are suggesting changes to').waitFor(); await line(bob, 'Quiet after ten').waitFor(); await line(bob, 'Quiet').locator('.bn-inline-content').click(); await bob.keyboard.press('End'); await bob.keyboard.type(' on school nights'); await bob.keyboard.press('Enter'); await bob.keyboard.type('Guests are welcome'); await line(bob, 'Feed the cat').locator('.bn-inline-content').click(); await bob.keyboard.press('End'); await bob.keyboard.press('Shift+Home'); await bob.keyboard.press('Delete'); await bob.keyboard.press('Backspace')
  await poll(() => text(bob), 'Shoes off at the door|Quiet after ten on school nights|Guests are welcome|Last one out locks up'); await shot(bob, 's-draft'); assert.equal(await text(pc), 'Shoes off at the door|Quiet after ten|Feed the cat twice|Last one out locks up'); assert.equal(await bob.locator('.tree .node').count(), 2); assert.equal(await pc.locator('.suggested').count(), 0)
  await line(pc, 'Shoes').locator('.bn-inline-content').click(); await pc.keyboard.press('End'); await pc.keyboard.type(', please') // the page moves on meanwhile
  await bob.waitForTimeout(1200); await btn('Send', bob).click(); await pc.locator('.suggested', { hasText: 'Bob suggested changes' }).waitFor()
})
await step('take one, leave one, take the rest', async () => {
  await btn('Look at them').click(); const r = pc.locator('.review'), ch = r.locator('.change'); await poll(() => ch.count(), 3); await shot(pc, 's-review'); await ch.nth(0).locator('ins', { hasText: 'on school nights' }).waitFor(); assert.match(await ch.nth(1).innerText(), /Text added\s+Guests are welcome/); assert.match(await ch.nth(2).innerText(), /Text removed\s+Feed the cat twice/)
  await btn('Accept this change', ch.nth(1)).click(); await poll(() => text(pc), 'Shoes off at the door, please|Quiet after ten|Guests are welcome|Feed the cat twice|Last one out locks up'); await btn('Leave this change out', ch.filter({ hasText: 'Feed the cat' })).click(); await poll(() => ch.count(), 1)
  await btn('Close', r).click(); await btn('Look at them').click(); await poll(() => ch.count(), 1); await btn('Accept all', r).click(); await poll(() => text(pc), 'Shoes off at the door, please|Quiet after ten on school nights|Guests are welcome|Feed the cat twice|Last one out locks up'); await poll(() => pc.locator('.suggested').count(), 0); await poll(() => text(bob), 'Shoes off at the door, please|Quiet after ten on school nights|Guests are welcome|Feed the cat twice|Last one out locks up')
  await pc.keyboard.press('Control+k'); await pc.locator('.finder input').fill('rules'); assert.equal(await pc.locator('.hits button', { hasText: 'Rules of the house' }).count(), 1)
  await pc.keyboard.press('Escape')
})
await step('begin, and think better of it', async () => {
  await menu(bob, 'Suggest changes'); await btn('Discard', bob).click(); await poll(async () => (await bob.locator('.draft-bar, .notice').count()), 0); await bob.locator('.toast button', { hasText: 'Undo' }).click(); await bob.getByText('You are suggesting changes to').waitFor(); await btn('Send', bob).click(); await btn('Look at them').click(); await pc.getByText('Nothing is different').waitFor(); await btn('Done', pc.locator('.review')).click(); await poll(() => pc.locator('.suggested').count(), 0)
})
await step('someone who can only look suggests too', async () => {
  await pc.keyboard.press('Control+,'); await btn('People').click(); await pc.getByLabel('Role of Bob').selectOption('viewer'); await pc.waitForTimeout(300); await pc.keyboard.press('Escape'); await bob.reload(); await bob.getByText('View only').first().waitFor(); await line(bob, 'Guests are').waitFor(); assert.equal(await ed(bob).getAttribute('contenteditable'), 'false')
  await menu(bob, 'Suggest changes'); const t = bob.locator('.try .bn-editor'); await t.locator('.bn-inline-content', { hasText: 'Guests are welcome' }).click(); await bob.keyboard.press('End'); await bob.keyboard.type(' on Sundays'); await shot(bob, 's-viewer'); await btn('Send', bob.locator('.try')).click(); await bob.locator('.toast', { hasText: 'were sent' }).waitFor(); assert.ok(!(await text(bob)).includes('Sundays'))
  await pc.locator('.suggested', { hasText: 'Bob suggested' }).waitFor(); await btn('Look at them').click(); await poll(() => pc.locator('.review .change').count(), 1); await btn('Accept all').click(); await line(pc, 'Guests are welcome on Sundays').waitFor(); await line(bob, 'Guests are welcome on Sundays').waitFor()
})
void pop
await finish()
